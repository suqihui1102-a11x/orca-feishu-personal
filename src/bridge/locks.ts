// 按键串行互斥锁工具：统一管理建聊锁、会议问答锁与会话回合锁，避免重复的成功/失败释放样板。

/** 按锁表和锁键串行执行异步任务；无论前序任务成功或失败，均保证释放并清理尾部槽位。 */
export function withKeyedLock<T>(
  locks: Map<string, Promise<void>>,
  lockKey: string,
  task: () => Promise<T>
): Promise<T> {
  const prev = locks.get(lockKey) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((resolve) => {
    release = resolve
  })
  const chain = prev.then(() => next)
  locks.set(lockKey, chain)
  const run = async (): Promise<T> => {
    try {
      return await task()
    } finally {
      release()
      if (locks.get(lockKey) === chain) {
        locks.delete(lockKey)
      }
    }
  }
  return prev.then(run, run)
}

/** 同步占位一把即时锁，返回释放函数（用于释放建聊锁前无缝衔接会话回合锁）。 */
export function acquireImmediateLock(
  locks: Map<string, Promise<void>>,
  lockKey: string
): () => void {
  const prev = locks.get(lockKey) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((resolve) => {
    release = resolve
  })
  const chain = prev.then(() => next)
  locks.set(lockKey, chain)
  return () => {
    release()
    if (locks.get(lockKey) === chain) {
      locks.delete(lockKey)
    }
  }
}

/** 按字典序依次获取多把键锁，杜绝多 Bot 交叉加锁产生死锁。 */
export function withSortedKeyedLocks<T>(
  locks: Map<string, Promise<void>>,
  keys: readonly string[],
  task: () => Promise<T>
): Promise<T> {
  const sorted = [...new Set(keys.map((k) => k.trim().toLowerCase()).filter(Boolean))].sort()
  const run = (index: number): Promise<T> => {
    if (index >= sorted.length) return task()
    return withKeyedLock(locks, sorted[index], () => run(index + 1))
  }
  return run(0)
}
