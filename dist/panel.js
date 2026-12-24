/*! Bundled dependencies: Preact — MIT License. See LICENSE.preact. */
"use strict";
(() => {
  // node_modules/preact/dist/preact.module.js
  var n;
  var l;
  var u;
  var t;
  var i;
  var r;
  var o;
  var e;
  var f;
  var c;
  var a;
  var s;
  var h;
  var p;
  var v;
  var y;
  var d = {};
  var w = [];
  var _ = /acit|ex(?:s|g|n|p|$)|rph|grid|ows|mnc|ntw|ine[ch]|zoo|^ord|itera/i;
  var g = Array.isArray;
  function m(n2, l3) {
    for (var u4 in l3) n2[u4] = l3[u4];
    return n2;
  }
  function b(n2) {
    n2 && n2.parentNode && n2.parentNode.removeChild(n2);
  }
  function k(l3, u4, t3) {
    var i3, r3, o3, e3 = {};
    for (o3 in u4) "key" == o3 ? i3 = u4[o3] : "ref" == o3 ? r3 = u4[o3] : e3[o3] = u4[o3];
    if (arguments.length > 2 && (e3.children = arguments.length > 3 ? n.call(arguments, 2) : t3), "function" == typeof l3 && null != l3.defaultProps) for (o3 in l3.defaultProps) void 0 === e3[o3] && (e3[o3] = l3.defaultProps[o3]);
    return x(l3, e3, i3, r3, null);
  }
  function x(n2, t3, i3, r3, o3) {
    var e3 = { type: n2, props: t3, key: i3, ref: r3, __k: null, __: null, __b: 0, __e: null, __c: null, constructor: void 0, __v: null == o3 ? ++u : o3, __i: -1, __u: 0 };
    return null == o3 && null != l.vnode && l.vnode(e3), e3;
  }
  function S(n2) {
    return n2.children;
  }
  function C(n2, l3) {
    this.props = n2, this.context = l3;
  }
  function $(n2, l3) {
    if (null == l3) return n2.__ ? $(n2.__, n2.__i + 1) : null;
    for (var u4; l3 < n2.__k.length; l3++) if (null != (u4 = n2.__k[l3]) && null != u4.__e) return u4.__e;
    return "function" == typeof n2.type ? $(n2) : null;
  }
  function I(n2) {
    if (n2.__P && n2.__d) {
      var u4 = n2.__v, t3 = u4.__e, i3 = [], r3 = [], o3 = m({}, u4);
      o3.__v = u4.__v + 1, l.vnode && l.vnode(o3), q(n2.__P, o3, u4, n2.__n, n2.__P.namespaceURI, 32 & u4.__u ? [t3] : null, i3, null == t3 ? $(u4) : t3, !!(32 & u4.__u), r3), o3.__v = u4.__v, o3.__.__k[o3.__i] = o3, D(i3, o3, r3), u4.__e = u4.__ = null, o3.__e != t3 && P(o3);
    }
  }
  function P(n2) {
    if (null != (n2 = n2.__) && null != n2.__c) return n2.__e = n2.__c.base = null, n2.__k.some(function(l3) {
      if (null != l3 && null != l3.__e) return n2.__e = n2.__c.base = l3.__e;
    }), P(n2);
  }
  function A(n2) {
    (!n2.__d && (n2.__d = true) && i.push(n2) && !H.__r++ || r != l.debounceRendering) && ((r = l.debounceRendering) || o)(H);
  }
  function H() {
    try {
      for (var n2, l3 = 1; i.length; ) i.length > l3 && i.sort(e), n2 = i.shift(), l3 = i.length, I(n2);
    } finally {
      i.length = H.__r = 0;
    }
  }
  function L(n2, l3, u4, t3, i3, r3, o3, e3, f4, c3, a3) {
    var s3, h3, p3, v3, y3, _2, g2 = t3 && t3.__k || w, m3 = l3.length;
    for (f4 = T(u4, l3, g2, f4, m3), s3 = 0; s3 < m3; s3++) null != (p3 = u4.__k[s3]) && (h3 = -1 != p3.__i && g2[p3.__i] || d, p3.__i = s3, _2 = q(n2, p3, h3, i3, r3, o3, e3, f4, c3, a3), v3 = p3.__e, p3.ref && h3.ref != p3.ref && (h3.ref && J(h3.ref, null, p3), a3.push(p3.ref, p3.__c || v3, p3)), null == y3 && null != v3 && (y3 = v3), 4 & p3.__u ? (f4 = j(p3, f4, n2), h3.__e && (h3.__e = null)) : "function" == typeof p3.type && void 0 !== _2 ? f4 = _2 : v3 && (f4 = v3.nextSibling), p3.__u &= -7);
    return u4.__e = y3, f4;
  }
  function T(n2, l3, u4, t3, i3) {
    var r3, o3, e3, f4, c3, a3 = u4.length, s3 = a3, h3 = 0;
    for (n2.__k = new Array(i3), r3 = 0; r3 < i3; r3++) null != (o3 = l3[r3]) && "boolean" != typeof o3 && "function" != typeof o3 ? ("string" == typeof o3 || "number" == typeof o3 || "bigint" == typeof o3 || o3.constructor == String ? o3 = n2.__k[r3] = x(null, o3, null, null, null) : g(o3) ? o3 = n2.__k[r3] = x(S, { children: o3 }, null, null, null) : void 0 === o3.constructor && o3.__b > 0 ? o3 = n2.__k[r3] = x(o3.type, o3.props, o3.key, o3.ref ? o3.ref : null, o3.__v) : n2.__k[r3] = o3, f4 = r3 + h3, o3.__ = n2, o3.__b = n2.__b + 1, e3 = null, -1 != (c3 = o3.__i = O(o3, u4, f4, s3)) && (s3--, (e3 = u4[c3]) && (e3.__u |= 2)), null == e3 || null == e3.__v ? (-1 == c3 && (i3 > a3 ? h3-- : i3 < a3 && h3++), "function" != typeof o3.type && (o3.__u |= 4)) : c3 != f4 && (c3 == f4 - 1 ? h3-- : c3 == f4 + 1 ? h3++ : (c3 > f4 ? h3-- : h3++, o3.__u |= 4))) : n2.__k[r3] = null;
    if (s3) for (r3 = 0; r3 < a3; r3++) null != (e3 = u4[r3]) && 0 == (2 & e3.__u) && (e3.__e == t3 && (t3 = $(e3)), K(e3, e3));
    return t3;
  }
  function j(n2, l3, u4) {
    var t3, i3;
    if ("function" == typeof n2.type) {
      for (t3 = n2.__k, i3 = 0; t3 && i3 < t3.length; i3++) t3[i3] && (t3[i3].__ = n2, l3 = j(t3[i3], l3, u4));
      return l3;
    }
    n2.__e != l3 && (l3 && n2.type && !l3.parentNode && (l3 = $(n2)), l3 = u4.insertBefore(n2.__e, l3 || null));
    do {
      l3 = l3 && l3.nextSibling;
    } while (null != l3 && 8 == l3.nodeType);
    return l3;
  }
  function O(n2, l3, u4, t3) {
    var i3, r3, o3, e3 = n2.key, f4 = n2.type, c3 = l3[u4], a3 = null != c3 && 0 == (2 & c3.__u);
    if (null === c3 && null == e3 || a3 && e3 == c3.key && f4 == c3.type) return u4;
    if (t3 > (a3 ? 1 : 0)) {
      for (i3 = u4 - 1, r3 = u4 + 1; i3 >= 0 || r3 < l3.length; ) if (null != (c3 = l3[o3 = i3 >= 0 ? i3-- : r3++]) && 0 == (2 & c3.__u) && e3 == c3.key && f4 == c3.type) return o3;
    }
    return -1;
  }
  function z(n2, l3, u4) {
    "-" == l3[0] ? n2.setProperty(l3, null == u4 ? "" : u4) : n2[l3] = null == u4 ? "" : "number" != typeof u4 || _.test(l3) ? u4 : u4 + "px";
  }
  function N(n2, l3, u4, t3, i3) {
    var r3, o3;
    n: if ("style" == l3) if ("string" == typeof u4) n2.style.cssText = u4;
    else {
      if ("string" == typeof t3 && (n2.style.cssText = t3 = ""), t3) for (l3 in t3) u4 && l3 in u4 || z(n2.style, l3, "");
      if (u4) for (l3 in u4) t3 && u4[l3] == t3[l3] || z(n2.style, l3, u4[l3]);
    }
    else if ("o" == l3[0] && "n" == l3[1]) r3 = l3 != (l3 = l3.replace(s, "$1")), o3 = l3.toLowerCase(), l3 = o3 in n2 || "onFocusOut" == l3 || "onFocusIn" == l3 ? o3.slice(2) : l3.slice(2), n2.l || (n2.l = {}), n2.l[l3 + r3] = u4, u4 ? t3 ? u4[a] = t3[a] : (u4[a] = h, n2.addEventListener(l3, r3 ? v : p, r3)) : n2.removeEventListener(l3, r3 ? v : p, r3);
    else {
      if ("http://www.w3.org/2000/svg" == i3) l3 = l3.replace(/xlink(H|:h)/, "h").replace(/sName$/, "s");
      else if ("width" != l3 && "height" != l3 && "href" != l3 && "list" != l3 && "form" != l3 && "tabIndex" != l3 && "download" != l3 && "rowSpan" != l3 && "colSpan" != l3 && "role" != l3 && "popover" != l3 && l3 in n2) try {
        n2[l3] = null == u4 ? "" : u4;
        break n;
      } catch (n3) {
      }
      "function" == typeof u4 || (null == u4 || false === u4 && "-" != l3[4] ? n2.removeAttribute(l3) : n2.setAttribute(l3, "popover" == l3 && 1 == u4 ? "" : u4));
    }
  }
  function V(n2) {
    return function(u4) {
      if (this.l) {
        var t3 = this.l[u4.type + n2];
        if (null == u4[c]) u4[c] = h++;
        else if (u4[c] < t3[a]) return;
        return t3(l.event ? l.event(u4) : u4);
      }
    };
  }
  function q(n2, u4, t3, i3, r3, o3, e3, f4, c3, a3) {
    var s3, h3, p3, v3, y3, d3, _2, k3, x2, M, I2, P2, A3, H2, T3, j3, F = u4.type;
    if (void 0 !== u4.constructor) return null;
    128 & t3.__u && (c3 = !!(32 & t3.__u), o3 = [f4 = u4.__e = t3.__e]), (s3 = l.__b) && s3(u4);
    n: if ("function" == typeof F) {
      h3 = e3.length;
      try {
        if (x2 = u4.props, M = F.prototype && F.prototype.render, I2 = (s3 = F.contextType) && i3[s3.__c], P2 = s3 ? I2 ? I2.props.value : s3.__ : i3, t3.__c ? k3 = (p3 = u4.__c = t3.__c).__ = p3.__E : (M ? u4.__c = p3 = new F(x2, P2) : (u4.__c = p3 = new C(x2, P2), p3.constructor = F, p3.render = Q), I2 && I2.sub(p3), p3.state || (p3.state = {}), p3.__n = i3, v3 = p3.__d = true, p3.__h = [], p3._sb = []), M && null == p3.__s && (p3.__s = p3.state), M && null != F.getDerivedStateFromProps && (p3.__s == p3.state && (p3.__s = m({}, p3.__s)), m(p3.__s, F.getDerivedStateFromProps(x2, p3.__s))), y3 = p3.props, d3 = p3.state, p3.__v = u4, v3) M && null == F.getDerivedStateFromProps && null != p3.componentWillMount && p3.componentWillMount(), M && null != p3.componentDidMount && p3.__h.push(p3.componentDidMount);
        else {
          if (M && null == F.getDerivedStateFromProps && x2 !== y3 && null != p3.componentWillReceiveProps && p3.componentWillReceiveProps(x2, P2), u4.__v == t3.__v || !p3.__e && null != p3.shouldComponentUpdate && false === p3.shouldComponentUpdate(x2, p3.__s, P2)) {
            u4.__v != t3.__v && (p3.props = x2, p3.state = p3.__s, p3.__d = false), u4.__e = t3.__e, u4.__k = t3.__k, u4.__k.some(function(n3) {
              n3 && (n3.__ = u4);
            }), w.push.apply(p3.__h, p3._sb), p3._sb = [], p3.__h.length && e3.push(p3), f4 = $(t3);
            break n;
          }
          null != p3.componentWillUpdate && p3.componentWillUpdate(x2, p3.__s, P2), M && null != p3.componentDidUpdate && p3.__h.push(function() {
            p3.componentDidUpdate(y3, d3, _2);
          });
        }
        if (p3.context = P2, p3.props = x2, p3.__P = n2, p3.__e = false, A3 = l.__r, H2 = 0, M) p3.state = p3.__s, p3.__d = false, A3 && A3(u4), s3 = p3.render(p3.props, p3.state, p3.context), w.push.apply(p3.__h, p3._sb), p3._sb = [];
        else do {
          p3.__d = false, A3 && A3(u4), s3 = p3.render(p3.props, p3.state, p3.context), p3.state = p3.__s;
        } while (p3.__d && ++H2 < 25);
        p3.state = p3.__s, null != p3.getChildContext && (i3 = m(m({}, i3), p3.getChildContext())), M && !v3 && null != p3.getSnapshotBeforeUpdate && (_2 = p3.getSnapshotBeforeUpdate(y3, d3)), T3 = null != s3 && s3.type === S && null == s3.key ? E(s3.props.children) : s3, f4 = L(n2, g(T3) ? T3 : [T3], u4, t3, i3, r3, o3, e3, f4, c3, a3), p3.base = u4.__e, u4.__u &= -161, p3.__h.length && e3.push(p3), k3 && (p3.__E = p3.__ = null);
      } catch (n3) {
        if (e3.length = h3, u4.__v = null, c3 || null != o3) {
          if (n3.then) {
            for (u4.__u |= c3 ? 160 : 128; f4 && 8 == f4.nodeType && f4.nextSibling; ) f4 = f4.nextSibling;
            null != o3 && (o3[o3.indexOf(f4)] = null), u4.__e = f4;
          } else if (null != o3) for (j3 = o3.length; j3--; ) b(o3[j3]);
        } else u4.__e = t3.__e;
        null == u4.__k && (u4.__k = t3.__k || []), n3.then || B(u4), l.__e(n3, u4, t3);
      }
    } else null == o3 && u4.__v == t3.__v ? (u4.__k = t3.__k, u4.__e = t3.__e) : f4 = u4.__e = G(t3.__e, u4, t3, i3, r3, o3, e3, c3, a3);
    return (s3 = l.diffed) && s3(u4), 128 & u4.__u ? void 0 : f4;
  }
  function B(n2) {
    n2 && (n2.__c && (n2.__c.__e = true), n2.__k && n2.__k.some(B));
  }
  function D(n2, u4, t3) {
    for (var i3 = 0; i3 < t3.length; i3++) J(t3[i3], t3[++i3], t3[++i3]);
    l.__c && l.__c(u4, n2), n2.some(function(u5) {
      try {
        n2 = u5.__h, u5.__h = [], n2.some(function(n3) {
          n3.call(u5);
        });
      } catch (n3) {
        l.__e(n3, u5.__v);
      }
    });
  }
  function E(n2) {
    return "object" != typeof n2 || null == n2 || n2.__b > 0 ? n2 : g(n2) ? n2.map(E) : void 0 !== n2.constructor ? null : m({}, n2);
  }
  function G(u4, t3, i3, r3, o3, e3, f4, c3, a3) {
    var s3, h3, p3, v3, y3, w3, _2, m3 = i3.props || d, k3 = t3.props, x2 = t3.type;
    if ("svg" == x2 ? o3 = "http://www.w3.org/2000/svg" : "math" == x2 ? o3 = "http://www.w3.org/1998/Math/MathML" : o3 || (o3 = "http://www.w3.org/1999/xhtml"), null != e3) {
      for (s3 = 0; s3 < e3.length; s3++) if ((y3 = e3[s3]) && "setAttribute" in y3 == !!x2 && (x2 ? y3.localName == x2 : 3 == y3.nodeType)) {
        u4 = y3, e3[s3] = null;
        break;
      }
    }
    if (null == u4) {
      if (null == x2) return document.createTextNode(k3);
      u4 = document.createElementNS(o3, x2, k3.is && k3), c3 && (l.__m && l.__m(t3, e3), c3 = false), e3 = null;
    }
    if (null == x2) m3 === k3 || c3 && u4.data == k3 || (u4.data = k3);
    else {
      if (e3 = "textarea" == x2 && null != k3.defaultValue ? null : e3 && n.call(u4.childNodes), !c3 && null != e3) for (m3 = {}, s3 = 0; s3 < u4.attributes.length; s3++) m3[(y3 = u4.attributes[s3]).name] = y3.value;
      for (s3 in m3) y3 = m3[s3], "dangerouslySetInnerHTML" == s3 ? p3 = y3 : "children" == s3 || s3 in k3 || "value" == s3 && "defaultValue" in k3 || "checked" == s3 && "defaultChecked" in k3 || N(u4, s3, null, y3, o3);
      for (s3 in k3) y3 = k3[s3], "children" == s3 ? v3 = y3 : "dangerouslySetInnerHTML" == s3 ? h3 = y3 : "value" == s3 ? w3 = y3 : "checked" == s3 ? _2 = y3 : c3 && "function" != typeof y3 || m3[s3] === y3 || N(u4, s3, y3, m3[s3], o3);
      if (h3) c3 || p3 && (h3.__html == p3.__html || h3.__html == u4.innerHTML) || (u4.innerHTML = h3.__html), t3.__k = [];
      else if (p3 && (u4.innerHTML = ""), L("template" == t3.type ? u4.content : u4, g(v3) ? v3 : [v3], t3, i3, r3, "foreignObject" == x2 ? "http://www.w3.org/1999/xhtml" : o3, e3, f4, e3 ? e3[0] : i3.__k && $(i3, 0), c3, a3), null != e3) for (s3 = e3.length; s3--; ) b(e3[s3]);
      c3 && "textarea" != x2 || (s3 = "value", "progress" == x2 && null == w3 ? u4.removeAttribute("value") : null != w3 && (w3 !== u4[s3] || "progress" == x2 && !w3 || "option" == x2 && w3 != m3[s3]) && N(u4, s3, w3, m3[s3], o3), s3 = "checked", null != _2 && _2 != u4[s3] && N(u4, s3, _2, m3[s3], o3));
    }
    return u4;
  }
  function J(n2, u4, t3) {
    try {
      if ("function" == typeof n2) {
        var i3 = "function" == typeof n2.__u;
        i3 && n2.__u(), i3 && null == u4 || (n2.__u = n2(u4));
      } else n2.current = u4;
    } catch (n3) {
      l.__e(n3, t3);
    }
  }
  function K(n2, u4, t3) {
    var i3, r3;
    if (l.unmount && l.unmount(n2), (i3 = n2.ref) && (i3.current && i3.current != n2.__e || J(i3, null, u4)), null != (i3 = n2.__c)) {
      if (i3.componentWillUnmount) try {
        i3.componentWillUnmount();
      } catch (n3) {
        l.__e(n3, u4);
      }
      i3.base = i3.__P = i3.__n = null;
    }
    if (i3 = n2.__k) for (r3 = 0; r3 < i3.length; r3++) i3[r3] && K(i3[r3], u4, t3 || "function" != typeof n2.type);
    t3 || b(n2.__e), n2.__c = n2.__ = n2.__e = void 0;
  }
  function Q(n2, l3, u4) {
    return this.constructor(n2, u4);
  }
  function R(u4, t3, i3) {
    var r3, o3, e3, f4;
    t3 == document && (t3 = document.documentElement), l.__ && l.__(u4, t3), o3 = (r3 = "function" == typeof i3) ? null : i3 && i3.__k || t3.__k, e3 = [], f4 = [], q(t3, u4 = (!r3 && i3 || t3).__k = k(S, null, [u4]), o3 || d, d, t3.namespaceURI, !r3 && i3 ? [i3] : o3 ? null : t3.firstChild ? n.call(t3.childNodes) : null, e3, !r3 && i3 ? i3 : o3 ? o3.__e : t3.firstChild, r3, f4), D(e3, u4, f4), u4.props.children = null;
  }
  n = w.slice, l = { __e: function(n2, l3, u4, t3) {
    for (var i3, r3, o3; l3 = l3.__; ) if ((i3 = l3.__c) && !i3.__) try {
      if ((r3 = i3.constructor) && null != r3.getDerivedStateFromError && (i3.setState(r3.getDerivedStateFromError(n2)), o3 = i3.__d), null != i3.componentDidCatch && (i3.componentDidCatch(n2, t3 || {}), o3 = i3.__d), o3) return i3.__E = i3;
    } catch (l4) {
      n2 = l4;
    }
    throw n2;
  } }, u = 0, t = function(n2) {
    return null != n2 && void 0 === n2.constructor;
  }, C.prototype.setState = function(n2, l3) {
    var u4;
    u4 = null != this.__s && this.__s != this.state ? this.__s : this.__s = m({}, this.state), "function" == typeof n2 && (n2 = n2(m({}, u4), this.props)), n2 && m(u4, n2), null != n2 && this.__v && (l3 && this._sb.push(l3), A(this));
  }, C.prototype.forceUpdate = function(n2) {
    this.__v && (this.__e = true, n2 && this.__h.push(n2), A(this));
  }, C.prototype.render = S, i = [], o = "function" == typeof Promise ? Promise.prototype.then.bind(Promise.resolve()) : setTimeout, e = function(n2, l3) {
    return n2.__v.__b - l3.__v.__b;
  }, H.__r = 0, f = Math.random().toString(8), c = "__d" + f, a = "__a" + f, s = /(PointerCapture)$|Capture$/i, h = 0, p = V(false), v = V(true), y = 0;

  // node_modules/preact/hooks/dist/hooks.module.js
  var t2;
  var r2;
  var u2;
  var i2;
  var o2 = 0;
  var f2 = [];
  var c2 = l;
  var e2 = c2.__b;
  var a2 = c2.__r;
  var v2 = c2.diffed;
  var l2 = c2.__c;
  var m2 = c2.unmount;
  var p2 = c2.__;
  function s2(n2, t3) {
    c2.__h && c2.__h(r2, n2, o2 || t3), o2 = 0;
    var u4 = r2.__H || (r2.__H = { __: [], __h: [] });
    return n2 >= u4.__.length && u4.__.push({}), u4.__[n2];
  }
  function d2(n2) {
    return o2 = 1, y2(D2, n2);
  }
  function y2(n2, u4, i3) {
    var o3 = s2(t2++, 2);
    if (o3.t = n2, !o3.__c && (o3.__ = [i3 ? i3(u4) : D2(void 0, u4), function(n3) {
      var t3 = o3.__N ? o3.__N[0] : o3.__[0], r3 = o3.t(t3, n3);
      t3 !== r3 && (o3.__N = [r3, o3.__[1]], o3.__c.setState({}));
    }], o3.__c = r2, !r2.__f)) {
      var f4 = function(n3, t3, r3) {
        if (!o3.__c.__H) return true;
        var u5 = false, i4 = o3.__c.props !== n3;
        if (o3.__c.__H.__.some(function(n4) {
          if (n4.__N) {
            u5 = true;
            var t4 = n4.__[0];
            n4.__ = n4.__N, n4.__N = void 0, t4 !== n4.__[0] && (i4 = true);
          }
        }), c3) {
          var f5 = c3.call(this, n3, t3, r3);
          return u5 ? f5 || i4 : f5;
        }
        return !u5 || i4;
      };
      r2.__f = true;
      var c3 = r2.shouldComponentUpdate, e3 = r2.componentWillUpdate;
      r2.componentWillUpdate = function(n3, t3, r3) {
        if (this.__e) {
          var u5 = c3;
          c3 = void 0, f4(n3, t3, r3), c3 = u5;
        }
        e3 && e3.call(this, n3, t3, r3);
      }, r2.shouldComponentUpdate = f4;
    }
    return o3.__N || o3.__;
  }
  function h2(n2, u4) {
    var i3 = s2(t2++, 3);
    !c2.__s && C2(i3.__H, u4) && (i3.__ = n2, i3.u = u4, r2.__H.__h.push(i3));
  }
  function A2(n2) {
    return o2 = 5, T2(function() {
      return { current: n2 };
    }, []);
  }
  function T2(n2, r3) {
    var u4 = s2(t2++, 7);
    return C2(u4.__H, r3) && (u4.__ = n2(), u4.__H = r3, u4.__h = n2), u4.__;
  }
  function q2(n2, t3) {
    return o2 = 8, T2(function() {
      return n2;
    }, t3);
  }
  function j2() {
    for (var n2; n2 = f2.shift(); ) {
      var t3 = n2.__H;
      if (n2.__P && t3) try {
        t3.__h.some(z2), t3.__h.some(B2), t3.__h = [];
      } catch (r3) {
        t3.__h = [], c2.__e(r3, n2.__v);
      }
    }
  }
  c2.__b = function(n2) {
    r2 = null, e2 && e2(n2);
  }, c2.__ = function(n2, t3) {
    n2 && t3.__k && t3.__k.__m && (n2.__m = t3.__k.__m), p2 && p2(n2, t3);
  }, c2.__r = function(n2) {
    a2 && a2(n2), t2 = 0;
    var i3 = (r2 = n2.__c).__H;
    i3 && (u2 === r2 ? (i3.__h = [], r2.__h = [], i3.__.some(function(n3) {
      n3.__N && (n3.__ = n3.__N), n3.u = n3.__N = void 0;
    })) : (i3.__h.some(z2), i3.__h.some(B2), i3.__h = [], t2 = 0)), u2 = r2;
  }, c2.diffed = function(n2) {
    v2 && v2(n2);
    var t3 = n2.__c;
    t3 && t3.__H && (t3.__H.__h.length && (1 !== f2.push(t3) && i2 === c2.requestAnimationFrame || ((i2 = c2.requestAnimationFrame) || w2)(j2)), t3.__H.__.some(function(n3) {
      n3.u && (n3.__H = n3.u, n3.u = void 0);
    })), u2 = r2 = null;
  }, c2.__c = function(n2, t3) {
    t3.some(function(n3) {
      try {
        n3.__h.some(z2), n3.__h = n3.__h.filter(function(n4) {
          return !n4.__ || B2(n4);
        });
      } catch (r3) {
        t3.some(function(n4) {
          n4.__h && (n4.__h = []);
        }), t3 = [], c2.__e(r3, n3.__v);
      }
    }), l2 && l2(n2, t3);
  }, c2.unmount = function(n2) {
    m2 && m2(n2);
    var t3, r3 = n2.__c;
    r3 && r3.__H && (r3.__H.__.some(function(n3) {
      try {
        z2(n3);
      } catch (n4) {
        t3 = n4;
      }
    }), r3.__H = void 0, t3 && c2.__e(t3, r3.__v));
  };
  var k2 = "function" == typeof requestAnimationFrame;
  function w2(n2) {
    var t3, r3 = function() {
      clearTimeout(u4), k2 && cancelAnimationFrame(t3), setTimeout(n2);
    }, u4 = setTimeout(r3, 35);
    k2 && (t3 = requestAnimationFrame(r3));
  }
  function z2(n2) {
    var t3 = r2, u4 = n2.__c;
    "function" == typeof u4 && (n2.__c = void 0, u4()), r2 = t3;
  }
  function B2(n2) {
    var t3 = r2;
    n2.__c = n2.__(), r2 = t3;
  }
  function C2(n2, t3) {
    return !n2 || n2.length !== t3.length || t3.some(function(t4, r3) {
      return t4 !== n2[r3];
    });
  }
  function D2(n2, t3) {
    return "function" == typeof t3 ? t3(n2) : t3;
  }

  // src/text.ts
  var ZWNJ = String.fromCharCode(8204);
  var ZWJ = String.fromCharCode(8205);
  var INLINE_UNRENDERABLE_RUN = new RegExp(
    String.raw`(?:[\s\p{Cc}\p{Zl}\p{Zp}]|(?!(?:${ZWNJ}|${ZWJ}))\p{Cf})+`,
    "gu"
  );
  var HANDOFF_FORMAT = new RegExp(
    String.raw`(?!(?:${ZWNJ}|${ZWJ}))\p{Cf}`,
    "gu"
  );
  var LINE_SEPARATORS = new RegExp(
    `[${String.fromCharCode(8232)}${String.fromCharCode(8233)}]`,
    "g"
  );

  // src/config.ts
  var REPLY_TIMEOUT_MINUTES = { min: 1, max: 60, default: 2 };
  var MAX_ROUTABLE_BOTS = 20;
  var DEFAULT_CONFIG = {
    appId: "",
    domain: "feishu",
    botName: "",
    dmAllowlist: [],
    groupsEnabled: false,
    groupAllowlist: [],
    groupSenderAllowlist: [],
    groupReplyMode: "in-place",
    ownerOpenId: "",
    personalSelfAtEnabled: false,
    personalPollIntervalSec: 8,
    personalChats: [],
    routableBots: [],
    meetingExcludedBots: [],
    onItReaction: true,
    showProgress: false,
    replyTimeoutMinutes: REPLY_TIMEOUT_MINUTES.default
  };
  function toggleBotName(list, botName, included) {
    const target = botName.trim();
    if (!target) return [...list];
    const rest = list.filter((name) => name.toLowerCase() !== target.toLowerCase());
    return included ? [...rest, target] : rest;
  }

  // src/panel/api.ts
  var NO_FRAME_MESSAGE = "\u8FD9\u4E2A\u9762\u677F\u9700\u8981\u5728 Orca \u684C\u9762\u5E94\u7528\u4E2D\u6253\u5F00\uFF1A\u5F53\u524D\u73AF\u5883\u6CA1\u6709 window.orca\uFF0C\u65E0\u6CD5\u8FDE\u63A5\u63D2\u4EF6 worker\u3002";
  function frameApi() {
    if (typeof window === "undefined") return void 0;
    return window.orca;
  }
  async function request(name, input, options) {
    const frame2 = frameApi();
    if (!frame2) throw new Error(NO_FRAME_MESSAGE);
    const cleanInput = input === void 0 ? void 0 : JSON.parse(JSON.stringify(input));
    return frame2.plugin.request(name, cleanInput, options);
  }
  function describeError(error, fallback = "\u64CD\u4F5C\u5931\u8D25\uFF0C\u8BF7\u67E5\u770B\u63D2\u4EF6\u65E5\u5FD7\u3002") {
    const message = error && typeof error === "object" && "message" in error ? String(error.message ?? "").trim() : error instanceof Error ? error.message.trim() : "";
    if (!message) return fallback;
    return message.length > 300 ? `${message.slice(0, 300)}\u2026` : message;
  }
  async function openExternal(url) {
    const shell = frameApi()?.shell;
    if (!shell) return false;
    const result = await shell.openExternal(url);
    return result.opened;
  }

  // node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js
  var f3 = 0;
  function u3(e3, t3, n2, o3, i3, u4) {
    t3 || (t3 = {});
    var a3, c3, p3 = t3;
    if ("ref" in p3) for (c3 in p3 = {}, t3) "ref" == c3 ? a3 = t3[c3] : p3[c3] = t3[c3];
    var l3 = { type: e3, props: p3, key: n2, ref: a3, __k: null, __: null, __b: 0, __e: null, __c: null, constructor: void 0, __v: --f3, __i: -1, __u: 0, __source: i3, __self: u4 };
    if ("function" == typeof e3 && (a3 = e3.defaultProps)) for (c3 in a3) void 0 === p3[c3] && (p3[c3] = a3[c3]);
    return l.vnode && l.vnode(l3), l3;
  }

  // src/panel/components.tsx
  function BrandMark() {
    return /* @__PURE__ */ u3("svg", { class: "brand-mark", viewBox: "0 0 24 24", width: "20", height: "20", "aria-hidden": "true", children: [
      /* @__PURE__ */ u3(
        "path",
        {
          d: "M13.6 4.4 C7.7 4.4 4.2 8.9 4.8 14.3 C5.2 17.2 7.1 19.3 9.7 20.1 C7.8 18.2 7.2 15.2 8.0 12.1 C8.9 8.7 11.4 6.5 14.2 5.9 C14.9 5.7 14.8 4.4 13.6 4.4 Z",
          fill: "currentColor",
          opacity: "0.52"
        }
      ),
      /* @__PURE__ */ u3(
        "path",
        {
          d: "M5.6 15.0 C7.5 18.9 12.2 20.6 16.4 18.6 C18.8 17.4 20.3 14.9 20.3 11.9 C20.3 10.6 19.4 10.0 18.4 10.6 L14.9 12.5 C14.5 12.7 14.4 13.2 14.7 13.6 C15.1 14.2 14.8 15.0 14.1 15.5 C11.7 17.0 8.1 16.8 5.6 15.0 Z",
          fill: "currentColor",
          opacity: "0.96"
        }
      ),
      /* @__PURE__ */ u3("circle", { cx: "12.2", cy: "11.6", r: "1.7", fill: "currentColor" })
    ] });
  }
  function Chevron() {
    return /* @__PURE__ */ u3("svg", { class: "select-chevron", viewBox: "0 0 16 16", width: "14", height: "14", "aria-hidden": "true", children: /* @__PURE__ */ u3(
      "path",
      {
        d: "m4 6 4 4 4-4",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.6",
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }
    ) });
  }
  function StatusPill({
    tone,
    dot,
    children
  }) {
    return /* @__PURE__ */ u3("span", { class: `pill pill-${tone}`, children: [
      dot ? /* @__PURE__ */ u3("span", { class: "pill-dot" }) : null,
      children
    ] });
  }
  function Card({
    title,
    description,
    actions,
    className,
    children
  }) {
    return /* @__PURE__ */ u3("section", { class: `card-section${className ? ` ${className}` : ""}`, children: [
      title || description || actions ? /* @__PURE__ */ u3("header", { class: "card-head", children: [
        /* @__PURE__ */ u3("div", { class: "card-head-text", children: [
          title ? /* @__PURE__ */ u3("h2", { class: "card-title", children: title }) : null,
          description ? /* @__PURE__ */ u3("p", { class: "card-desc", children: description }) : null
        ] }),
        actions ? /* @__PURE__ */ u3("div", { class: "card-actions", children: actions }) : null
      ] }) : null,
      /* @__PURE__ */ u3("div", { class: "card-surface", children })
    ] });
  }
  function Field({
    label,
    hint,
    htmlFor,
    children
  }) {
    return /* @__PURE__ */ u3("div", { class: "field", children: [
      /* @__PURE__ */ u3("label", { class: "field-label", for: htmlFor, children: label }),
      children,
      hint ? /* @__PURE__ */ u3("p", { class: "field-hint", children: hint }) : null
    ] });
  }
  function TogglePill({
    checked,
    onChange,
    disabled,
    ariaLabel,
    title,
    tone = "primary"
  }) {
    return /* @__PURE__ */ u3(
      "button",
      {
        type: "button",
        class: `switch switch-${tone}`,
        role: "switch",
        "aria-checked": checked ? "true" : "false",
        "aria-label": ariaLabel,
        title,
        disabled,
        onClick: () => onChange(!checked),
        children: /* @__PURE__ */ u3("span", { class: "switch-thumb" })
      }
    );
  }
  function Switch({
    checked,
    onChange,
    label,
    hint,
    disabled,
    tone = "primary"
  }) {
    return /* @__PURE__ */ u3("label", { class: `switch-row ${disabled ? "is-disabled" : ""}`, children: [
      /* @__PURE__ */ u3("span", { class: "switch-text", children: [
        /* @__PURE__ */ u3("span", { class: "switch-label", children: label }),
        hint ? /* @__PURE__ */ u3("span", { class: "switch-hint", children: hint }) : null
      ] }),
      /* @__PURE__ */ u3(
        "button",
        {
          type: "button",
          class: `switch switch-${tone}`,
          role: "switch",
          "aria-checked": checked ? "true" : "false",
          disabled,
          onClick: () => onChange(!checked),
          children: /* @__PURE__ */ u3("span", { class: "switch-thumb" })
        }
      )
    ] });
  }
  function Alert({
    tone = "danger",
    children
  }) {
    return /* @__PURE__ */ u3("div", { class: `alert alert-${tone}`, role: "alert", children });
  }
  function Toast({
    text,
    tone,
    lifted
  }) {
    return /* @__PURE__ */ u3("div", { class: `toast toast-${tone} ${lifted ? "toast-lifted" : ""}`, role: "status", "aria-live": "polite", children: text });
  }
  function Modal({
    title,
    children,
    confirmLabel,
    secondaryLabel,
    danger,
    busy,
    onConfirm,
    onSecondary,
    onCancel
  }) {
    h2(() => {
      if (busy) return;
      const onKeyDown = (event) => {
        if (event.key === "Escape" && !event.isComposing) onCancel();
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [busy, onCancel]);
    return /* @__PURE__ */ u3("div", { class: "modal-backdrop", role: "dialog", "aria-modal": "true", "aria-label": String(title), children: /* @__PURE__ */ u3("div", { class: "modal", children: [
      /* @__PURE__ */ u3("h2", { class: "modal-title", children: title }),
      /* @__PURE__ */ u3("div", { class: "modal-body", children }),
      /* @__PURE__ */ u3("div", { class: "modal-actions", children: [
        /* @__PURE__ */ u3("button", { type: "button", class: "btn", onClick: onCancel, disabled: busy, children: "\u53D6\u6D88" }),
        secondaryLabel !== void 0 ? /* @__PURE__ */ u3("button", { type: "button", class: "btn", onClick: onSecondary, disabled: busy, children: secondaryLabel }) : null,
        /* @__PURE__ */ u3(
          "button",
          {
            type: "button",
            class: danger ? "btn btn-danger" : "btn btn-primary",
            onClick: onConfirm,
            disabled: busy,
            children: confirmLabel
          }
        )
      ] })
    ] }) });
  }
  function Skeleton({ width, height }) {
    return /* @__PURE__ */ u3("div", { class: "skeleton", style: { width, height } });
  }
  function EmptyState({
    title,
    hint
  }) {
    return /* @__PURE__ */ u3("div", { class: "empty", children: [
      /* @__PURE__ */ u3("p", { class: "empty-title", children: title }),
      hint ? /* @__PURE__ */ u3("p", { class: "empty-hint", children: hint }) : null
    ] });
  }

  // src/panel/state.ts
  function decideView(config) {
    return config.appId.trim() !== "" && config.hasSecret ? "settings" : "setup";
  }
  var CONNECTION_LABEL = {
    connected: "\u5DF2\u8FDE\u63A5",
    connecting: "\u8FDE\u63A5\u4E2D",
    disconnected: "\u672A\u8FDE\u63A5",
    error: "\u8FDE\u63A5\u9519\u8BEF"
  };
  var CONNECTION_TONE = {
    connected: "success",
    connecting: "accent",
    disconnected: "neutral",
    error: "danger"
  };
  var DOMAIN_LABEL = {
    feishu: "\u98DE\u4E66\uFF08\u4E2D\u56FD\uFF09",
    lark: "Lark\uFF08\u56FD\u9645\u7248\uFF09"
  };
  var TEXT_DRAFT_KEYS = [
    "dmAllowlist",
    "groupAllowlist",
    "groupSenderAllowlist"
  ];
  var DISCRETE_DRAFT_KEYS = [
    "botName",
    "groupsEnabled",
    "groupReplyMode",
    "routableBots",
    "meetingExcludedBots",
    "onItReaction",
    "showProgress",
    "replyTimeoutMinutes"
  ];
  function isDiscreteDraftKey(key) {
    return DISCRETE_DRAFT_KEYS.includes(key);
  }
  function personalFields(value) {
    const { ownerOpenId, personalPollIntervalSec, personalSelfAtEnabled, personalChats } = value;
    return { ownerOpenId, personalPollIntervalSec, personalSelfAtEnabled, personalChats };
  }
  var PERSONAL_KEYS = [
    "ownerOpenId",
    "personalSelfAtEnabled",
    "personalPollIntervalSec",
    "personalChats"
  ];
  function dirtyPersonalFields(draft, saved) {
    const patch = personalFields(draft);
    for (const key of PERSONAL_KEYS) {
      if (draft[key] === saved[key] || key === "personalChats" && JSON.stringify(draft[key]) === JSON.stringify(saved[key])) delete patch[key];
    }
    return patch;
  }
  function validPollInterval(seconds) {
    return Number.isInteger(seconds) && seconds >= 5 && seconds <= 120;
  }
  function draftFromConfig(config) {
    return {
      ...personalFields(config),
      appId: config.appId,
      domain: config.domain,
      botName: config.botName,
      dmAllowlist: idsToText(config.dmAllowlist),
      groupsEnabled: config.groupsEnabled,
      groupAllowlist: idsToText(config.groupAllowlist),
      groupSenderAllowlist: idsToText(config.groupSenderAllowlist),
      groupReplyMode: config.groupReplyMode,
      routableBots: [...config.routableBots],
      meetingExcludedBots: [...config.meetingExcludedBots],
      onItReaction: config.onItReaction,
      showProgress: config.showProgress,
      replyTimeoutMinutes: config.replyTimeoutMinutes
    };
  }
  var parsedIdLinesCache = /* @__PURE__ */ new Map();
  var MAX_ID_LINES_CACHE = 16;
  function parseIdLines(text) {
    const hit = parsedIdLinesCache.get(text);
    if (hit) return [...hit];
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const raw of text.split(/\r?\n/)) {
      const value = raw.trim();
      if (!value || value.startsWith("#")) continue;
      if (seen.has(value)) continue;
      seen.add(value);
      out.push(value);
    }
    if (parsedIdLinesCache.size >= MAX_ID_LINES_CACHE) {
      const oldest = parsedIdLinesCache.keys().next().value;
      if (oldest !== void 0) parsedIdLinesCache.delete(oldest);
    }
    parsedIdLinesCache.set(text, out);
    return [...out];
  }
  function idsToText(ids) {
    return ids.join("\n");
  }
  function appendAllowedId(text, id) {
    const value = id.trim();
    if (!value) return text;
    const ids = parseIdLines(text);
    if (ids.includes(value)) return text;
    const kept = text.replace(/\s+$/, "");
    return kept ? `${kept}
${value}` : value;
  }
  function draftToInput(draft, personal = personalFields(draft)) {
    if (personal.personalPollIntervalSec !== void 0 && !validPollInterval(personal.personalPollIntervalSec)) {
      throw new Error("\u8F6E\u8BE2\u95F4\u9694\u8BF7\u586B\u5199 5\u2013120 \u4E4B\u95F4\u7684\u6574\u6570\u3002");
    }
    return {
      ...personal,
      appId: draft.appId.trim(),
      domain: draft.domain,
      botName: draft.botName.trim(),
      dmAllowlist: parseIdLines(draft.dmAllowlist),
      groupsEnabled: draft.groupsEnabled,
      groupAllowlist: parseIdLines(draft.groupAllowlist),
      groupSenderAllowlist: parseIdLines(draft.groupSenderAllowlist),
      groupReplyMode: draft.groupReplyMode,
      routableBots: draft.routableBots,
      meetingExcludedBots: draft.meetingExcludedBots,
      onItReaction: draft.onItReaction,
      showProgress: draft.showProgress,
      replyTimeoutMinutes: draft.replyTimeoutMinutes
    };
  }
  function sameList(left, right) {
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }
  function dirtyTextKeys(draft, saved) {
    return TEXT_DRAFT_KEYS.filter((key) => !sameList(parseIdLines(draft[key]), saved[key]));
  }
  function countDirtyTextKeys(draft, saved) {
    return dirtyTextKeys(draft, saved).length + Number(Object.keys(dirtyPersonalFields(draft, saved)).length > 0);
  }
  function textKeyForRefused(kind) {
    if (kind === "dm") return "dmAllowlist";
    if (kind === "group-sender") return "groupSenderAllowlist";
    return "groupAllowlist";
  }
  function withTextDraft(draft, key, text) {
    switch (key) {
      case "dmAllowlist":
        return { ...draft, dmAllowlist: text };
      case "groupAllowlist":
        return { ...draft, groupAllowlist: text };
      case "groupSenderAllowlist":
        return { ...draft, groupSenderAllowlist: text };
    }
  }
  function buildDiscreteSaveInput(saved, patch) {
    const merged = draftFromConfig(saved);
    if (patch.botName !== void 0) merged.botName = patch.botName;
    if (patch.groupsEnabled !== void 0) merged.groupsEnabled = patch.groupsEnabled;
    if (patch.groupReplyMode !== void 0) merged.groupReplyMode = patch.groupReplyMode;
    if (patch.routableBots !== void 0) merged.routableBots = [...patch.routableBots];
    if (patch.meetingExcludedBots !== void 0) {
      merged.meetingExcludedBots = [...patch.meetingExcludedBots];
    }
    if (patch.onItReaction !== void 0) merged.onItReaction = patch.onItReaction;
    if (patch.showProgress !== void 0) merged.showProgress = patch.showProgress;
    if (patch.replyTimeoutMinutes !== void 0) {
      merged.replyTimeoutMinutes = patch.replyTimeoutMinutes;
    }
    const input = draftToInput(merged);
    if (patch.meetingExcludedBots === void 0) delete input.meetingExcludedBots;
    return input;
  }
  function buildTextSaveInput(saved, draft) {
    const input = {
      ...draftToInput(draft, dirtyPersonalFields(draft, saved)),
      appId: saved.appId,
      domain: saved.domain
    };
    delete input.meetingExcludedBots;
    return input;
  }
  function addToList(list, id) {
    const value = id.trim();
    if (!value || list.includes(value)) return [...list];
    return [...list, value];
  }
  function buildRefusedSaveInput(saved, kind, id) {
    const input = draftToInput(draftFromConfig(saved));
    delete input.meetingExcludedBots;
    if (kind === "dm") input.dmAllowlist = addToList(input.dmAllowlist, id);
    else if (kind === "group-sender") input.groupSenderAllowlist = addToList(input.groupSenderAllowlist, id);
    else input.groupAllowlist = addToList(input.groupAllowlist, id);
    return input;
  }
  function appendRefusedToDraft(draft, kind, id) {
    const key = textKeyForRefused(kind);
    return withTextDraft(draft, key, appendAllowedId(draft[key], id));
  }
  function revertTextDraft(draft, saved) {
    return {
      ...draft,
      ...personalFields(saved),
      dmAllowlist: idsToText(saved.dmAllowlist),
      groupAllowlist: idsToText(saved.groupAllowlist),
      groupSenderAllowlist: idsToText(saved.groupSenderAllowlist)
    };
  }
  function mergeConfigIntoDraft(next, draft, previous, pendingDiscreteKeys = /* @__PURE__ */ new Set()) {
    const merged = draftFromConfig(next);
    Object.assign(merged, dirtyPersonalFields(draft, previous));
    if (next.appId === previous.appId && next.domain === previous.domain) {
      merged.appId = draft.appId;
      merged.domain = draft.domain;
    }
    for (const key of TEXT_DRAFT_KEYS) {
      if (!sameList(parseIdLines(draft[key]), previous[key])) merged[key] = draft[key];
    }
    if (pendingDiscreteKeys.has("botName")) merged.botName = draft.botName;
    if (pendingDiscreteKeys.has("groupsEnabled")) merged.groupsEnabled = draft.groupsEnabled;
    if (pendingDiscreteKeys.has("groupReplyMode")) merged.groupReplyMode = draft.groupReplyMode;
    if (pendingDiscreteKeys.has("routableBots")) merged.routableBots = [...draft.routableBots];
    if (pendingDiscreteKeys.has("meetingExcludedBots")) {
      merged.meetingExcludedBots = [...draft.meetingExcludedBots];
    }
    if (pendingDiscreteKeys.has("onItReaction")) merged.onItReaction = draft.onItReaction;
    if (pendingDiscreteKeys.has("showProgress")) merged.showProgress = draft.showProgress;
    if (pendingDiscreteKeys.has("replyTimeoutMinutes")) {
      merged.replyTimeoutMinutes = draft.replyTimeoutMinutes;
    }
    return merged;
  }
  function discreteValueMatches(draft, values, key) {
    switch (key) {
      case "botName":
        return draft.botName === values.botName;
      case "groupsEnabled":
        return draft.groupsEnabled === values.groupsEnabled;
      case "groupReplyMode":
        return draft.groupReplyMode === values.groupReplyMode;
      case "routableBots":
        return sameList(draft.routableBots, values.routableBots ?? []);
      case "meetingExcludedBots":
        return sameList(draft.meetingExcludedBots, values.meetingExcludedBots ?? []);
      case "onItReaction":
        return draft.onItReaction === values.onItReaction;
      case "showProgress":
        return draft.showProgress === values.showProgress;
      case "replyTimeoutMinutes":
        return draft.replyTimeoutMinutes === values.replyTimeoutMinutes;
    }
  }
  function rollbackDiscreteDraft(draft, attempted, saved, keys) {
    let next = draft;
    for (const key of keys) {
      if (!discreteValueMatches(draft, attempted, key)) continue;
      switch (key) {
        case "botName":
          next = { ...next, botName: saved.botName };
          break;
        case "groupsEnabled":
          next = { ...next, groupsEnabled: saved.groupsEnabled };
          break;
        case "groupReplyMode":
          next = { ...next, groupReplyMode: saved.groupReplyMode };
          break;
        case "routableBots":
          next = { ...next, routableBots: [...saved.routableBots] };
          break;
        case "meetingExcludedBots":
          next = { ...next, meetingExcludedBots: [...saved.meetingExcludedBots] };
          break;
        case "onItReaction":
          next = { ...next, onItReaction: saved.onItReaction };
          break;
        case "showProgress":
          next = { ...next, showProgress: saved.showProgress };
          break;
        case "replyTimeoutMinutes":
          next = { ...next, replyTimeoutMinutes: saved.replyTimeoutMinutes };
          break;
      }
    }
    return next;
  }
  var INITIAL_QR_STATE = {
    status: "idle",
    session: null,
    error: null,
    busy: false
  };
  var QR_STATUS_LABEL = {
    idle: "\u672A\u5F00\u59CB",
    polling: "\u7B49\u5F85\u624B\u673A\u786E\u8BA4",
    success: "\u5DF2\u6210\u529F\u6388\u6743",
    error: "\u6388\u6743\u5931\u8D25",
    cancelled: "\u5DF2\u53D6\u6D88"
  };
  var QR_STATUS_TONE = {
    idle: "neutral",
    polling: "accent",
    success: "success",
    error: "danger",
    cancelled: "warning"
  };
  function qrReducer(state, action) {
    switch (action.type) {
      case "start":
        return { status: "idle", session: null, error: null, busy: true };
      case "ready":
        return { status: "polling", session: action.session, error: null, busy: false };
      case "failed":
        return { status: "error", session: null, error: action.error, busy: false };
      case "cancel-requested":
        return { ...state, busy: true };
      case "update":
        if (action.event.sessionId !== state.session?.sessionId) return state;
        switch (action.event.status) {
          case "success":
            return { status: "success", session: null, error: null, busy: false };
          case "error":
            return {
              status: "error",
              session: null,
              error: action.event.error ?? "\u6388\u6743\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002",
              busy: false
            };
          case "cancelled":
            return {
              status: "cancelled",
              session: null,
              error: action.event.error ?? "\u6388\u6743\u5DF2\u53D6\u6D88\u3002",
              busy: false
            };
          case "polling":
          default:
            return { ...state, status: "polling", busy: false };
        }
    }
  }

  // src/panel/tabs/access.tsx
  function formatRelativeTime(at, now = Date.now()) {
    if (!Number.isFinite(at) || at <= 0) return "\u65F6\u95F4\u672A\u77E5";
    const seconds = Math.max(0, Math.round((now - at) / 1e3));
    if (seconds < 60) return "\u521A\u521A";
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} \u5206\u949F\u524D`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} \u5C0F\u65F6\u524D`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days} \u5929\u524D`;
    return new Date(at).toLocaleDateString();
  }
  var REPLY_MODE_HINT = {
    "in-place": "\u76F4\u63A5\u5728\u7FA4\u804A\u539F\u4F4D\u7F6E\u56DE\u590D\uFF0C\u7FA4\u5185\u6210\u5458\u53EF\u89C1\u3002",
    thread: "\u6309\u89E6\u53D1\u6D88\u606F\u81EA\u52A8\u521B\u5EFA\u72EC\u7ACB\u8BDD\u9898\u56DE\u590D\uFF0C\u4FDD\u6301\u7FA4\u4E3B\u5C4F\u6574\u6D01\u3002",
    "owner-dm": "\u7FA4\u5185\u4E0D\u52A0\u8868\u60C5\u3001\u4E0D\u53D1\u8FDB\u5EA6\u5361\u3001\u4E0D\u56DE\u590D\uFF1B\u7ED3\u679C\u5168\u90E8\u79C1\u804A\u89E6\u53D1\u8005\u5E76\u9644\u4E00\u952E\u56DE\u7FA4\u94FE\u63A5\u3002"
  };
  function AccessTab(props) {
    const { config, draft, onDraftChange, onAutoSave, status, onAllowRefused, busy } = props;
    const [savingRefusedId, setSavingRefusedId] = d2(null);
    const [inspectDisabledGroups, setInspectDisabledGroups] = d2(false);
    const dmCount = parseIdLines(draft.dmAllowlist).length;
    const groupCount = parseIdLines(draft.groupAllowlist).length;
    const groupSenderCount = parseIdLines(draft.groupSenderAllowlist).length;
    const savedGroupCount = config.groupAllowlist.length;
    const savedGroupSenderCount = config.groupSenderAllowlist.length;
    const groupListDirty = parseIdLines(draft.groupAllowlist).join("\n") !== config.groupAllowlist.join("\n") || parseIdLines(draft.groupSenderAllowlist).join("\n") !== config.groupSenderAllowlist.join("\n");
    const refused = status?.lastRefused ?? null;
    const refusedList = refused?.kind === "dm" ? config.dmAllowlist : refused?.kind === "group-sender" ? config.groupSenderAllowlist : config.groupAllowlist;
    const refusedPresent = refused ? refusedList.includes(refused.id) : false;
    const refusedSaving = refused !== null && savingRefusedId === refused.id;
    const refusedBadge = refused?.kind === "dm" ? "badge-accent" : refused?.kind === "group-sender" ? "badge-warn" : "badge-neutral";
    const refusedKind = refused?.kind === "dm" ? "\u53D1\u9001\u8005 open_id" : refused?.kind === "group-sender" ? "\u7FA4\u53D1\u9001\u8005 open_id" : "\u7FA4 chat_id";
    const refusedTitle = refused?.kind === "dm" ? "\u79C1\u804A DM" : refused?.kind === "group-sender" ? "\u7FA4\u53D1\u9001\u8005" : "\u7FA4\u804A";
    const refusedAddLabel = refused?.kind === "dm" ? "\u7ACB\u5373\u52A0\u5165 DM \u540D\u5355" : refused?.kind === "group-sender" ? "\u7ACB\u5373\u52A0\u5165\u7FA4\u53D1\u9001\u8005\u540D\u5355" : "\u7ACB\u5373\u52A0\u5165\u7FA4\u5217\u8868";
    const refusedCard = /* @__PURE__ */ u3(
      Card,
      {
        title: "\u6700\u8FD1\u88AB\u62D2\u7EDD\u7684\u6765\u6E90",
        description: "\u9ED8\u8BA4\u62D2\u7EDD\u65F6\u4EC5\u8BB0\u5F55\u6765\u6E90 ID\uFF0C\u4E0D\u8BB0\u5F55\u4EFB\u4F55\u6D88\u606F\u6B63\u6587\u3002",
        children: refused ? /* @__PURE__ */ u3("div", { class: "refused", children: [
          /* @__PURE__ */ u3("div", { class: "refused-head", children: [
            /* @__PURE__ */ u3("span", { class: `badge ${refusedBadge}`, children: refusedTitle }),
            /* @__PURE__ */ u3("span", { class: "refused-kind", children: refusedKind }),
            /* @__PURE__ */ u3("span", { class: "refused-time", children: formatRelativeTime(refused.at) })
          ] }),
          /* @__PURE__ */ u3("code", { class: "refused-id", children: refused.id }),
          /* @__PURE__ */ u3("div", { class: "actions", children: [
            /* @__PURE__ */ u3(
              "button",
              {
                type: "button",
                class: "btn btn-sm btn-primary",
                disabled: refusedPresent || busy || refusedSaving,
                onClick: () => {
                  if (refusedSaving) return;
                  setSavingRefusedId(refused.id);
                  void onAllowRefused(refused).finally(() => setSavingRefusedId(null));
                },
                children: refusedPresent ? "\u5DF2\u5728\u767D\u540D\u5355" : refusedAddLabel
              }
            ),
            /* @__PURE__ */ u3("span", { class: "field-hint", children: (refused.kind === "group" || refused.kind === "group-sender") && !draft.groupsEnabled ? "\u70B9\u51FB\u7ACB\u5373\u751F\u6548\uFF1B\u8FD8\u9700\u4E0B\u65B9\u6253\u5F00\u300C\u5141\u8BB8\u7FA4\u804A\u300D\u3002" : "\u70B9\u51FB\u7ACB\u5373\u751F\u6548\uFF0C\u4E0D\u5F71\u54CD\u5176\u4ED6\u672A\u4FDD\u5B58\u8349\u7A3F\u3002" })
          ] })
        ] }) : /* @__PURE__ */ u3(
          EmptyState,
          {
            title: "\u6682\u65E0\u88AB\u62D2\u7EDD\u7684\u6765\u6E90",
            hint: "\u672A\u6388\u6743\u8D26\u53F7\u6216\u7FA4\u804A\u53D1\u6D88\u606F\u65F6\uFF0C\u8FD9\u91CC\u4F1A\u51FA\u73B0\u5176 open_id / chat_id \u4F9B\u4E00\u952E\u653E\u884C\u3002"
          }
        )
      }
    );
    return /* @__PURE__ */ u3(S, { children: [
      refused ? refusedCard : null,
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u79C1\u804A\u8BBF\u95EE",
          description: "\u9ED8\u8BA4\u62D2\u7EDD\u672A\u6388\u6743\u79C1\u804A\uFF1B\u626B\u7801\u6388\u6743\u4F1A\u81EA\u52A8\u52A0\u5165\u626B\u7801\u4EBA\u7684 open_id\u3002",
          actions: /* @__PURE__ */ u3("span", { class: "value-chip", children: [
            dmCount,
            " \u4EBA"
          ] }),
          children: /* @__PURE__ */ u3(
            Field,
            {
              label: "DM \u5141\u8BB8\u7684 open_id",
              htmlFor: "dm-allowlist",
              hint: "\u6BCF\u884C\u4E00\u4E2A\uFF0C\u652F\u6301 # \u6CE8\u91CA\uFF1B\u4FEE\u6539\u540E\u70B9\u51FB\u5E95\u90E8\u300C\u4FDD\u5B58\u66F4\u6539\u300D\u751F\u6548\u3002",
              children: /* @__PURE__ */ u3(
                "textarea",
                {
                  class: "textarea",
                  rows: 3,
                  id: "dm-allowlist",
                  value: draft.dmAllowlist,
                  placeholder: "ou_owner_example",
                  onInput: (event) => onDraftChange({ dmAllowlist: event.currentTarget.value })
                }
              )
            }
          )
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u7FA4\u804A\u8BBF\u95EE",
          description: "\u4E25\u683C\u53CC\u767D\u540D\u5355\uFF1A\u5FC5\u987B\u540C\u65F6\u547D\u4E2D\u7FA4 chat_id \u4E0E\u7FA4\u5185\u53D1\u9001\u8005 open_id\uFF0C\u4E14\u76F4\u63A5 @\u673A\u5668\u4EBA\uFF08@\u6240\u6709\u4EBA\u4E0D\u7B97\uFF09\u3002",
          actions: /* @__PURE__ */ u3("span", { class: "value-chip", children: draft.groupsEnabled ? `${groupCount} \u7FA4 \xB7 ${groupSenderCount} \u4EBA` : "\u5DF2\u5173\u95ED" }),
          children: [
            /* @__PURE__ */ u3(
              Switch,
              {
                checked: draft.groupsEnabled,
                onChange: (checked) => onAutoSave({ groupsEnabled: checked }),
                label: "\u5141\u8BB8\u7FA4\u804A",
                hint: "\u7ACB\u5373\u751F\u6548\uFF1B\u5173\u95ED\u540E\u4FDD\u7559\u4E0B\u65B9\u5DF2\u586B\u5199\u7684\u767D\u540D\u5355\uFF0C\u4E0D\u4F1A\u6E05\u7A7A\u3002"
              }
            ),
            draft.groupsEnabled ? /* @__PURE__ */ u3("div", { class: "readiness-row", "aria-label": "\u7FA4\u804A\u89E6\u53D1\u6761\u4EF6\u72B6\u6001", children: [
              /* @__PURE__ */ u3("span", { class: "readiness-chip is-ok", children: "\u2713 \u5DF2\u5F00\u542F\u7FA4\u804A" }),
              /* @__PURE__ */ u3("span", { class: `readiness-chip ${groupCount > 0 ? "is-ok" : "is-missing"}`, children: groupCount > 0 ? `\u2713 \u7FA4\u540D\u5355 ${groupCount}` : "\u25CB \u7F3A\u5C11\u7FA4 chat_id" }),
              /* @__PURE__ */ u3("span", { class: `readiness-chip ${groupSenderCount > 0 ? "is-ok" : "is-missing"}`, children: groupSenderCount > 0 ? `\u2713 \u53D1\u9001\u8005 ${groupSenderCount}` : "\u25CB \u7F3A\u5C11\u53D1\u9001\u8005" }),
              /* @__PURE__ */ u3("span", { class: "readiness-chip", children: "\u9700\u76F4\u63A5 @\u673A\u5668\u4EBA" })
            ] }) : /* @__PURE__ */ u3("div", { class: "collapsed-summary", children: [
              /* @__PURE__ */ u3("span", { class: "field-hint", children: [
                "\u7FA4\u804A\u5DF2\u5173\u95ED\uFF08\u5DF2\u4FDD\u5B58 ",
                savedGroupCount,
                " \u7FA4\u3001",
                savedGroupSenderCount,
                " \u53D1\u9001\u8005",
                groupListDirty ? "\uFF1B\u542B\u672A\u4FDD\u5B58\u8349\u7A3F" : "",
                "\uFF09\u3002"
              ] }),
              /* @__PURE__ */ u3(
                "button",
                {
                  type: "button",
                  class: "btn btn-sm",
                  onClick: () => setInspectDisabledGroups((v3) => !v3),
                  children: inspectDisabledGroups ? "\u6536\u8D77" : groupListDirty ? "\u67E5\u770B\u8349\u7A3F" : "\u67E5\u770B\u5DF2\u4FDD\u5B58"
                }
              )
            ] }),
            draft.groupsEnabled || inspectDisabledGroups ? /* @__PURE__ */ u3(S, { children: [
              /* @__PURE__ */ u3(Field, { label: "\u7FA4 chat_id \u767D\u540D\u5355", htmlFor: "group-allowlist", hint: "\u6BCF\u884C\u4E00\u4E2A\uFF1B\u5173\u95ED\u7FA4\u804A\u65F6\u53EA\u8BFB\u3002", children: /* @__PURE__ */ u3(
                "textarea",
                {
                  class: "textarea",
                  rows: 3,
                  id: "group-allowlist",
                  value: draft.groupAllowlist,
                  placeholder: "oc_group_example",
                  disabled: !draft.groupsEnabled,
                  onInput: (event) => onDraftChange({ groupAllowlist: event.currentTarget.value })
                }
              ) }),
              /* @__PURE__ */ u3(
                Field,
                {
                  label: "\u7FA4\u5185\u53D1\u9001\u8005 open_id \u767D\u540D\u5355\uFF08\u5FC5\u586B\uFF09",
                  htmlFor: "group-senders",
                  hint: "\u7559\u7A7A\u8868\u793A\u7FA4\u5185\u65E0\u4EBA\u53EF\u89E6\u53D1 Bot\uFF0C\u5355\u9760\u7FA4\u767D\u540D\u5355\u4E0D\u4F1A\u653E\u884C\u6574\u7FA4\u3002",
                  children: /* @__PURE__ */ u3(
                    "textarea",
                    {
                      class: "textarea",
                      rows: 3,
                      id: "group-senders",
                      value: draft.groupSenderAllowlist,
                      placeholder: "ou_owner_example",
                      disabled: !draft.groupsEnabled,
                      onInput: (event) => onDraftChange({ groupSenderAllowlist: event.currentTarget.value })
                    }
                  )
                }
              ),
              /* @__PURE__ */ u3(
                Field,
                {
                  label: "\u7FA4\u89E6\u53D1\u540E\u7684\u56DE\u590D\u4F4D\u7F6E",
                  htmlFor: "group-reply",
                  hint: REPLY_MODE_HINT[draft.groupReplyMode],
                  children: /* @__PURE__ */ u3("div", { class: "select-wrap", children: [
                    /* @__PURE__ */ u3(
                      "select",
                      {
                        class: "select",
                        id: "group-reply",
                        value: draft.groupReplyMode,
                        disabled: !draft.groupsEnabled || busy,
                        onChange: (event) => onAutoSave({
                          groupReplyMode: event.currentTarget.value
                        }),
                        children: [
                          /* @__PURE__ */ u3("option", { value: "in-place", children: "\u7FA4\u5185\u56DE\u590D" }),
                          /* @__PURE__ */ u3("option", { value: "thread", children: "\u8BDD\u9898\u56DE\u590D" }),
                          /* @__PURE__ */ u3("option", { value: "owner-dm", children: "\u4EC5\u79C1\u804A\u53D1\u9001\u8005" })
                        ]
                      }
                    ),
                    /* @__PURE__ */ u3(Chevron, {})
                  ] })
                }
              )
            ] }) : null
          ]
        }
      ),
      !refused ? refusedCard : null
    ] });
  }

  // src/panel/tabs/application.tsx
  function ApplicationTab(props) {
    const { config, draft, authMethod, onReauthorize, onManualSetup, onClearSecret } = props;
    return /* @__PURE__ */ u3(S, { children: [
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u5E94\u7528\u4FE1\u606F",
          description: "\u66F4\u6362\u98DE\u4E66\u5E94\u7528\u6216\u66F4\u65B0\u51ED\u636E\u65F6\uFF0C\u53EF\u91CD\u65B0\u626B\u7801\u6388\u6743\u6216\u5207\u6362\u4E3A\u624B\u52A8\u586B\u5199\u3002",
          children: [
            /* @__PURE__ */ u3("dl", { class: "info-list", children: [
              /* @__PURE__ */ u3("div", { class: "info-row", children: [
                /* @__PURE__ */ u3("dt", { children: "\u5E94\u7528 ID" }),
                /* @__PURE__ */ u3("dd", { class: "mono", children: config.appId || draft.appId || "\u672A\u914D\u7F6E" })
              ] }),
              /* @__PURE__ */ u3("div", { class: "info-row", children: [
                /* @__PURE__ */ u3("dt", { children: "\u5F00\u653E\u5E73\u53F0" }),
                /* @__PURE__ */ u3("dd", { children: DOMAIN_LABEL[config.domain] })
              ] }),
              /* @__PURE__ */ u3("div", { class: "info-row", children: [
                /* @__PURE__ */ u3("dt", { children: "App Secret" }),
                /* @__PURE__ */ u3("dd", { children: config.hasSecret ? "\u5DF2\u4FDD\u5B58\u5230\u7CFB\u7EDF\u5BC6\u94A5\u5E93" : "\u672A\u4FDD\u5B58" })
              ] }),
              /* @__PURE__ */ u3("div", { class: "info-row", children: [
                /* @__PURE__ */ u3("dt", { children: "\u63A5\u5165\u72B6\u6001" }),
                /* @__PURE__ */ u3("dd", { children: authMethod })
              ] })
            ] }),
            /* @__PURE__ */ u3("div", { class: "divider" }),
            /* @__PURE__ */ u3("div", { class: "actions", children: [
              /* @__PURE__ */ u3("button", { type: "button", class: "btn", onClick: onReauthorize, children: "\u91CD\u65B0\u6388\u6743" }),
              /* @__PURE__ */ u3("button", { type: "button", class: "btn", onClick: onManualSetup, children: "\u624B\u52A8\u586B\u5199" })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u6743\u9650\u4E0E\u4E8B\u4EF6",
          description: "\u4F7F\u7528\u6700\u5C0F\u6743\u9650\u6A21\u677F\uFF087 \u9879\u6743\u9650 \xB7 1 \u9879\u4E8B\u4EF6\uFF09\uFF0C\u4E0D\u4E0B\u8F7D\u56FE\u7247\u3001\u6587\u4EF6\u6216\u97F3\u89C6\u9891\u5185\u5BB9\u3002",
          children: [
            /* @__PURE__ */ u3("p", { class: "body-text", children: "\u5728\u5F00\u653E\u5E73\u53F0\u786E\u8BA4\u5E94\u7528\u5DF2\u53D1\u5E03\uFF0C\u5E76\u91C7\u7528\u300C\u957F\u8FDE\u63A5\uFF08WebSocket\uFF09\u300D\u65B9\u5F0F\u63A5\u6536\u6D88\u606F\u4E8B\u4EF6\u3002\u626B\u7801\u6388\u6743\u4F1A\u5C1D\u8BD5\u6309\u6A21\u677F\u9884\u586B\u6743\u9650\uFF1B\u79DF\u6237\u9650\u5236\u65F6\u53EF\u5728\u5F00\u653E\u5E73\u53F0\u624B\u52A8\u8865\u9F50\u3002" }),
            /* @__PURE__ */ u3("details", { class: "inline-details", children: [
              /* @__PURE__ */ u3("summary", { class: "inline-details-summary", children: "\u67E5\u770B\u5B8C\u6574\u6743\u9650\u4E0E\u4E8B\u4EF6\u6E05\u5355" }),
              /* @__PURE__ */ u3("ul", { class: "cmd-cheat-list", children: [
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "im:message" }),
                  " / ",
                  /* @__PURE__ */ u3("code", { children: "im:message.p2p_msg:readonly" }),
                  " / ",
                  /* @__PURE__ */ u3("code", { children: "im:message.group_at_msg:readonly" })
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "im:message:send_as_bot" }),
                  " / ",
                  /* @__PURE__ */ u3("code", { children: "im:message.reactions:write_only" })
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "im:chat:readonly" }),
                  " / ",
                  /* @__PURE__ */ u3("code", { children: "im:chat.members:read" })
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  "\u8BA2\u9605\u4E8B\u4EF6\uFF1A",
                  /* @__PURE__ */ u3("code", { children: "im.message.receive_v1" }),
                  "\uFF08\u957F\u8FDE\u63A5\uFF09"
                ] })
              ] })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u5371\u9669\u64CD\u4F5C",
          description: "\u6E05\u9664 App Secret \u4F1A\u65AD\u5F00 Bot \u8FDE\u63A5\uFF0C\u4F46\u4F1A\u4FDD\u7559\u767D\u540D\u5355\u3001Bot \u9009\u62E9\u4E0E\u4E2A\u4EBA\u81EA @ \u89C4\u5219\u3002",
          className: "card-danger",
          children: /* @__PURE__ */ u3("div", { class: "actions", children: /* @__PURE__ */ u3(
            "button",
            {
              type: "button",
              class: "btn btn-danger",
              disabled: !config.hasSecret,
              onClick: onClearSecret,
              children: "\u6E05\u9664\u5BC6\u94A5"
            }
          ) })
        }
      )
    ] });
  }

  // src/panel/tabs/connection.tsx
  function botOptions(bots, current) {
    const options = bots.map((bot) => ({
      value: bot.name,
      label: bot.paused ? `${bot.name}\uFF08\u5DF2\u6682\u505C\uFF09` : bot.name
    }));
    if (current && !options.some((option) => option.value === current)) {
      options.unshift({ value: current, label: `${current}\uFF08\u5F53\u524D\u914D\u7F6E\uFF09` });
    }
    return options;
  }
  function ConnectionTab(props) {
    const {
      draft,
      bots,
      botsError,
      botsLoading,
      busy,
      onDraftChange,
      onAutoSave,
      onToggleMeetingExcluded,
      onRefreshBots
    } = props;
    const options = T2(() => botOptions(bots, draft.botName), [bots, draft.botName]);
    const matrixRows = T2(() => {
      const routableSet = new Set(draft.routableBots.map((n2) => n2.toLowerCase()));
      const excludedSet = new Set(draft.meetingExcludedBots.map((n2) => n2.toLowerCase()));
      const discoveredLower = new Set(bots.map((b2) => b2.name.toLowerCase()));
      const rows = bots.map((bot) => {
        const lower = bot.name.toLowerCase();
        return {
          key: bot.id || bot.name,
          name: bot.name,
          hint: bot.paused ? "\u5DF2\u6682\u505C" : bot.agent || "Orca Bot",
          discovered: true,
          paused: bot.paused,
          routable: routableSet.has(lower),
          meetingExcluded: excludedSet.has(lower)
        };
      });
      for (const savedName of draft.meetingExcludedBots) {
        const lower = savedName.toLowerCase();
        if (discoveredLower.has(lower)) continue;
        rows.push({
          key: `saved-${savedName}`,
          name: savedName,
          hint: "\u79BB\u7EBF \xB7 \u5DF2\u4FDD\u5B58",
          discovered: false,
          paused: false,
          routable: routableSet.has(lower),
          meetingExcluded: true
        });
      }
      return rows;
    }, [bots, draft.routableBots, draft.meetingExcludedBots]);
    const routingAtLimit = draft.routableBots.length >= MAX_ROUTABLE_BOTS;
    return /* @__PURE__ */ u3(S, { children: [
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u9ED8\u8BA4\u8DEF\u7531",
          actions: /* @__PURE__ */ u3(
            "button",
            {
              type: "button",
              class: "btn btn-sm",
              disabled: busy || botsLoading,
              onClick: onRefreshBots,
              children: botsLoading ? "\u5237\u65B0\u4E2D\u2026" : "\u5237\u65B0 Bot \u5217\u8868"
            }
          ),
          children: [
            /* @__PURE__ */ u3("div", { class: "inline-setting-row", children: [
              /* @__PURE__ */ u3("div", { class: "inline-setting-text", children: [
                /* @__PURE__ */ u3("label", { class: "inline-setting-label", htmlFor: "target-bot", children: "\u9ED8\u8BA4\u4E3B Bot" }),
                /* @__PURE__ */ u3("span", { class: "field-hint", children: "\u672A\u6307\u5B9A /BotName \u65F6\u7531\u6B64 Bot \u5904\u7406" })
              ] }),
              /* @__PURE__ */ u3("div", { class: "select-wrap inline-setting-select", children: [
                /* @__PURE__ */ u3(
                  "select",
                  {
                    class: "select select-compact",
                    id: "target-bot",
                    value: draft.botName,
                    disabled: busy,
                    onChange: (event) => onAutoSave({ botName: event.currentTarget.value }),
                    children: [
                      draft.botName === "" ? /* @__PURE__ */ u3("option", { value: "", disabled: true, children: "\u9009\u62E9\u4E00\u4E2A Orca Bot" }) : null,
                      options.map((option) => /* @__PURE__ */ u3("option", { value: option.value, children: option.label }, option.value))
                    ]
                  }
                ),
                /* @__PURE__ */ u3(Chevron, {})
              ] })
            ] }),
            botsError ? /* @__PURE__ */ u3(Alert, { tone: "warning", children: [
              "\u8BFB\u53D6 Bot \u5217\u8868\u5931\u8D25\uFF1A",
              botsError
            ] }) : null
          ]
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "Bot \u6743\u9650\u77E9\u9635",
          description: "\u7EDF\u4E00\u7BA1\u7406\u6BCF\u4E2A Bot \u7684 /BotName \u591A\u8DEF\u7531\u6388\u6743\u4E0E /meet \u4F1A\u8BAE\u4E0A\u4E0B\u6587\u9694\u79BB\uFF1B\u4E24\u9879\u76F8\u4E92\u72EC\u7ACB\u3002",
          actions: /* @__PURE__ */ u3("span", { class: "value-chip", children: [
            "\u8DEF\u7531 ",
            draft.routableBots.length,
            "/",
            MAX_ROUTABLE_BOTS,
            " \xB7 \u9694\u79BB ",
            draft.meetingExcludedBots.length
          ] }),
          children: [
            matrixRows.length === 0 ? /* @__PURE__ */ u3("p", { class: "field-hint", children: "\u5148\u5237\u65B0 Bot \u5217\u8868\u3002\u5217\u8868\u4E3A\u7A7A\u65F6\u65E0\u6CD5\u52FE\u9009\uFF1B\u5DF2\u4FDD\u5B58\u7684\u8DEF\u7531\u4E0E\u9694\u79BB\u540D\u5355\u4F1A\u4FDD\u7559\u3002" }) : /* @__PURE__ */ u3("div", { class: "bot-matrix", role: "group", "aria-label": "Bot \u6743\u9650\u77E9\u9635", children: [
              /* @__PURE__ */ u3("div", { class: "bot-matrix-head", "aria-hidden": "true", children: [
                /* @__PURE__ */ u3("span", { children: "Bot" }),
                /* @__PURE__ */ u3("span", { children: "\u5141\u8BB8\u8DEF\u7531" }),
                /* @__PURE__ */ u3("span", { children: "\u9694\u79BB\u4F1A\u8BAE" })
              ] }),
              matrixRows.map((row) => {
                const isPrimary = draft.botName.trim() !== "" && row.name.toLowerCase() === draft.botName.trim().toLowerCase();
                return /* @__PURE__ */ u3("div", { class: "bot-matrix-row", children: [
                  /* @__PURE__ */ u3("div", { class: "bot-matrix-info", children: [
                    /* @__PURE__ */ u3("span", { class: "bot-matrix-name", children: [
                      row.name,
                      isPrimary ? /* @__PURE__ */ u3("span", { class: "badge badge-accent", children: "\u4E3B" }) : null
                    ] }),
                    /* @__PURE__ */ u3("span", { class: "bot-matrix-hint", children: row.hint })
                  ] }),
                  /* @__PURE__ */ u3("div", { class: "bot-matrix-controls", children: [
                    /* @__PURE__ */ u3(
                      "div",
                      {
                        class: `matrix-toggle ${!row.discovered || isPrimary && !row.routable ? "is-disabled" : ""}`,
                        title: isPrimary && !row.routable ? "\u5F53\u524D\u4E3B Bot \u9ED8\u8BA4\u652F\u6301\u663E\u5F0F /BotName \u8DEF\u7531\uFF0C\u65E0\u9700\u5360\u7528\u591A\u8DEF\u7531\u540D\u989D" : !row.discovered ? "\u672A\u5728\u672C\u5730\u53D1\u73B0\u8BE5 Bot\uFF0C\u65E0\u6CD5\u4FEE\u6539\u8DEF\u7531\u6388\u6743" : "\u5141\u8BB8\u901A\u8FC7 /BotName \u6307\u5B9A\u8DEF\u7531\u5230\u8BE5 Bot",
                        children: [
                          /* @__PURE__ */ u3("span", { class: "matrix-toggle-label", children: "\u8DEF\u7531" }),
                          /* @__PURE__ */ u3(
                            TogglePill,
                            {
                              checked: isPrimary ? true : row.routable,
                              disabled: busy || !row.discovered || isPrimary && !row.routable || !row.routable && routingAtLimit,
                              ariaLabel: isPrimary && !row.routable ? `${row.name} \u4E3B Bot \u9ED8\u8BA4\u5141\u8BB8\u8DEF\u7531` : `${row.name} \u5141\u8BB8\u8DEF\u7531`,
                              onChange: (checked) => {
                                const next = toggleBotName(draft.routableBots, row.name, checked);
                                onAutoSave({ routableBots: next });
                              }
                            }
                          )
                        ]
                      }
                    ),
                    /* @__PURE__ */ u3(
                      "div",
                      {
                        class: "matrix-toggle",
                        title: "\u5F00\u542F\u540E\u7981\u6B62\u901A\u8FC7 /meet \u5411\u8BE5 Bot \u6CE8\u5165\u4F1A\u8BAE\u8F6C\u5199\u3001\u804A\u5929\u4E0E\u5171\u4EAB\u6587\u6863",
                        children: [
                          /* @__PURE__ */ u3("span", { class: "matrix-toggle-label", children: "\u9694\u4F1A" }),
                          /* @__PURE__ */ u3(
                            TogglePill,
                            {
                              checked: row.meetingExcluded,
                              disabled: busy,
                              tone: "amber",
                              ariaLabel: `${row.name} \u9694\u79BB\u4F1A\u8BAE`,
                              onChange: (checked) => onToggleMeetingExcluded(row.name, checked)
                            }
                          )
                        ]
                      }
                    )
                  ] })
                ] }, row.key);
              })
            ] }),
            routingAtLimit ? /* @__PURE__ */ u3("p", { class: "field-hint", children: [
              "\u591A Bot \u8DEF\u7531\u6700\u591A\u52FE\u9009 ",
              MAX_ROUTABLE_BOTS,
              " \u4E2A\uFF0C\u8BF7\u5148\u53D6\u6D88\u4E00\u9879\u518D\u6DFB\u52A0\uFF08\u4F1A\u8BAE\u9694\u79BB\u4E0D\u9650\u6570\u91CF\uFF09\u3002"
            ] }) : null,
            /* @__PURE__ */ u3("details", { class: "inline-details", children: [
              /* @__PURE__ */ u3("summary", { class: "inline-details-summary", children: "\u67E5\u770B\u98DE\u4E66\u5185\u7F6E\u547D\u4EE4\u901F\u67E5" }),
              /* @__PURE__ */ u3("ul", { class: "cmd-cheat-list", children: [
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "/new [\u95EE\u9898]" }),
                  " \u2014 \u91CD\u7F6E\u5F53\u524D\u4F1A\u8BDD\u6620\u5C04\uFF08\u53EF\u76F4\u63A5\u8DDF\u65B0\u95EE\u9898\uFF09"
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "/meet [\u95EE\u9898]" }),
                  " \u2014 \u67E5\u5F53\u524D\u6D3B\u8DC3\u4F1A\u8BAE\uFF0C\u6216\u5E26\u5B9E\u65F6\u5B57\u5E55\u4E0E\u5171\u4EAB\u6587\u6863\u63D0\u95EE"
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "/meet /Bot \u9700\u6C42" }),
                  " \u2014 \u5E26\u4F1A\u8BAE\u4E0A\u4E0B\u6587\u4E00\u952E\u6D3E\u7ED9\u6307\u5B9A Bot \u65B0\u4F1A\u8BDD\u5904\u7406"
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "/chats [Bot]" }),
                  " \xB7 ",
                  /* @__PURE__ */ u3("code", { children: "/use \u5E8F\u53F7" }),
                  " \u2014 \u67E5\u770B\u5E76\u5207\u6362\u4E2A\u4EBA\u79C1\u804A\u5386\u53F2/\u684C\u9762\u4F1A\u8BDD"
                ] }),
                /* @__PURE__ */ u3("li", { children: [
                  /* @__PURE__ */ u3("code", { children: "/status [Bot]" }),
                  " \u2014 \u67E5\u770B\u5F53\u524D\u7ED1\u5B9A\u4F1A\u8BDD\u4E0E\u6D3B\u8DC3\u4F1A\u8BAE\u6982\u89C8"
                ] })
              ] })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u56DE\u590D\u4E0E\u53CD\u9988\u4F53\u9A8C",
          description: "\u63A7\u5236\u6BCF\u6761\u6D88\u606F\u7684\u6700\u957F\u7B49\u5F85\u65F6\u957F\u3001\u5904\u7406\u4E2D\u8868\u60C5\u4E0E\u8FDB\u5EA6\u5361\u7247\u3002\u6240\u6709\u66F4\u6539\u81EA\u52A8\u4FDD\u5B58\u3002",
          children: [
            /* @__PURE__ */ u3("div", { class: "setting-block", children: [
              /* @__PURE__ */ u3("div", { class: "setting-block-head", children: [
                /* @__PURE__ */ u3("span", { class: "field-label", children: "\u56DE\u590D\u6700\u957F\u7B49\u5F85" }),
                /* @__PURE__ */ u3("span", { class: "value-chip", children: [
                  draft.replyTimeoutMinutes,
                  " \u5206\u949F"
                ] })
              ] }),
              /* @__PURE__ */ u3(
                "input",
                {
                  class: "range",
                  type: "range",
                  min: REPLY_TIMEOUT_MINUTES.min,
                  max: REPLY_TIMEOUT_MINUTES.max,
                  step: 1,
                  value: draft.replyTimeoutMinutes,
                  "aria-label": "\u6700\u957F\u7B49\u5F85\u5206\u949F\u6570",
                  onInput: (event) => onDraftChange({ replyTimeoutMinutes: Number(event.currentTarget.value) }),
                  onChange: (event) => onAutoSave({ replyTimeoutMinutes: Number(event.currentTarget.value) })
                }
              ),
              /* @__PURE__ */ u3("div", { class: "range-scale", children: [
                /* @__PURE__ */ u3("span", { children: [
                  REPLY_TIMEOUT_MINUTES.min,
                  " \u5206\u949F"
                ] }),
                /* @__PURE__ */ u3("span", { children: [
                  "\u9ED8\u8BA4 ",
                  REPLY_TIMEOUT_MINUTES.default,
                  " \u5206\u949F \xB7 \u8D85\u65F6\u4E0D\u53D6\u6D88 Orca \u56DE\u5408"
                ] }),
                /* @__PURE__ */ u3("span", { children: [
                  REPLY_TIMEOUT_MINUTES.max,
                  " \u5206\u949F"
                ] })
              ] })
            ] }),
            /* @__PURE__ */ u3("div", { class: "divider" }),
            /* @__PURE__ */ u3(
              Switch,
              {
                checked: draft.onItReaction,
                onChange: (checked) => onAutoSave({ onItReaction: checked }),
                label: "\u5904\u7406\u65F6\u6DFB\u52A0\u72B6\u6001\u8868\u60C5\uFF08OnIt\uFF09",
                hint: "\u5B8C\u6210\u540E\u81EA\u52A8\u79FB\u9664\uFF1B\u4E0D\u652F\u6301 OnIt \u65F6\u81EA\u52A8\u56DE\u9000 EYES / THUMBSUP\u3002\u7FA4\u804A\u9009\u300C\u4EC5\u79C1\u804A\u53D1\u9001\u8005\u300D\u65F6\u4E0D\u52A0\u8868\u60C5\u3002"
              }
            ),
            /* @__PURE__ */ u3("div", { class: "divider" }),
            /* @__PURE__ */ u3(
              Switch,
              {
                checked: draft.showProgress,
                onChange: (checked) => onAutoSave({ showProgress: checked }),
                label: "\u540C\u6B65\u5904\u7406\u8FC7\u7A0B\uFF08\u539F\u5730\u66F4\u65B0\u8FDB\u5EA6\u5361\uFF09",
                hint: "\u7FA4\u804A\u53EA\u53D1\u57FA\u7840\u5361\uFF08\u72B6\u6001\u4E0E\u5DE5\u5177\u540D\uFF09\uFF1B\u601D\u8003\u6458\u8981\u4E0E\u547D\u4EE4\u8BE6\u60C5\u4EC5\u79C1\u804A\u53D1\u7ED9 DM \u767D\u540D\u5355\u6210\u5458\u5E76\u8131\u654F\u3002"
              }
            )
          ]
        }
      )
    ] });
  }

  // src/panel/tabs/personal.tsx
  var REPLY_AS_LABEL = {
    bot: "Bot \u8BDD\u9898",
    "owner-dm": "\u4EC5\u79C1\u804A\u6211",
    user: "\u672C\u4EBA\u8BDD\u9898"
  };
  var FOLLOWUP_LABEL = {
    owner: "\u81EA\u52A8\u7EED\u804A",
    explicit: "\u6BCF\u6B21\u9700 @"
  };
  var REPLY_AS_HINT = {
    bot: "\u4F7F\u7528\u98DE\u4E66\u5E94\u7528 Bot \u8EAB\u4EFD\u56DE\u590D\u5230\u7ED1\u5B9A\u8BDD\u9898\uFF0C\u9700\u8FDE\u63A5 Bot \u5E94\u7528\u3002",
    "owner-dm": "\u4EC5\u79C1\u804A\u56DE\u590D\u7ED9 Owner \u672C\u4EBA\u5E76\u9644\u56DE\u7FA4\u94FE\u63A5\uFF0C\u7FA4\u5185\u5B8C\u5168\u9759\u9ED8\u3002",
    user: "\u4EE5\u672C\u673A lark-cli \u672C\u4EBA\u8EAB\u4EFD\u56DE\u590D\u8BDD\u9898\uFF08\u9700 im:message.send_as_user\uFF09\uFF0C\u53EF\u72EC\u7ACB\u4E8E Bot \u5E94\u7528\u8FD0\u884C\u3002"
  };
  function PersonalTab({ draft, status, onDraftChange }) {
    const rules = draft.personalChats;
    const validInterval = validPollInterval(draft.personalPollIntervalSec);
    const [expandedSet, setExpandedSet] = d2(() => {
      const initial = /* @__PURE__ */ new Set();
      if (rules.length <= 1 && rules.length > 0) initial.add(0);
      rules.forEach((r3, idx) => {
        if (!r3.chatId.trim()) initial.add(idx);
      });
      return initial;
    });
    const setRules = (next) => onDraftChange({ personalChats: next });
    const update = (i3, patch) => setRules(rules.map((r3, j3) => j3 === i3 ? { ...r3, ...patch } : r3));
    const toggleRule = (index) => {
      setExpandedSet((prev) => {
        const next = new Set(prev);
        if (next.has(index)) next.delete(index);
        else next.add(index);
        return next;
      });
    };
    const addRule = () => {
      const nextIndex = rules.length;
      setRules([...rules, { chatId: "", chatType: "group", replyAs: "bot", followUp: "owner" }]);
      setExpandedSet((prev) => {
        const next = new Set(prev);
        next.add(nextIndex);
        return next;
      });
    };
    const removeRule = (index) => {
      setRules(rules.filter((_2, j3) => j3 !== index));
      setExpandedSet((prev) => {
        const next = /* @__PURE__ */ new Set();
        for (const idx of prev) {
          if (idx < index) next.add(idx);
          else if (idx > index) next.add(idx - 1);
        }
        return next;
      });
    };
    return /* @__PURE__ */ u3(S, { children: [
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u4E2A\u4EBA\u81EA @\uFF08lark-cli\uFF09",
          description: "\u901A\u8FC7\u672C\u673A\u7528\u6237\u6388\u6743\u76D1\u542C\u767D\u540D\u5355\u4F1A\u8BDD\u4E2D\u672C\u4EBA\u53D1\u51FA\u7684\u6D88\u606F\uFF1B\u672C\u9875\u6240\u6709\u4FEE\u6539\u70B9\u51FB\u5E95\u90E8\u300C\u4FDD\u5B58\u66F4\u6539\u300D\u751F\u6548\u3002",
          children: [
            status?.pollerError ? /* @__PURE__ */ u3(Alert, { children: [
              "\u8F6E\u8BE2\u5F02\u5E38\uFF1A",
              status.pollerError
            ] }) : null,
            /* @__PURE__ */ u3(
              Switch,
              {
                checked: draft.personalSelfAtEnabled,
                onChange: (personalSelfAtEnabled) => onDraftChange({ personalSelfAtEnabled }),
                label: "\u542F\u7528\u4E2A\u4EBA\u81EA @ \u8F6E\u8BE2",
                hint: "\u4E0E\u98DE\u4E66\u5E94\u7528\u8FDE\u63A5\u76F8\u4E92\u72EC\u7ACB\uFF0C\u8BF7\u5148\u5728\u300C\u8FDE\u63A5\u300D\u9875\u9009\u597D\u9ED8\u8BA4\u4E3B Bot\u3002"
              }
            ),
            /* @__PURE__ */ u3("div", { class: "divider" }),
            /* @__PURE__ */ u3(
              Field,
              {
                label: "Owner open_id",
                htmlFor: "personal-owner",
                hint: "\u540C\u65F6\u7528\u4E8E\u9A8C\u8BC1 /meet\u3001/chats\u3001/use \u4E2A\u4EBA\u9690\u79C1\u547D\u4EE4\u6743\u9650\uFF08\u5173\u95ED\u8F6E\u8BE2\u65F6\u4E5F\u53EF\u72EC\u7ACB\u586B\u5199\uFF09\u3002",
                children: /* @__PURE__ */ u3(
                  "input",
                  {
                    id: "personal-owner",
                    class: "input mono",
                    "aria-label": "Owner open_id",
                    value: draft.ownerOpenId,
                    placeholder: "ou_owner_example",
                    onInput: (e3) => onDraftChange({ ownerOpenId: e3.currentTarget.value })
                  }
                )
              }
            ),
            /* @__PURE__ */ u3(
              Field,
              {
                label: "\u8F6E\u8BE2\u95F4\u9694\uFF08\u79D2\uFF09",
                htmlFor: "personal-interval",
                hint: "\u652F\u6301 5\u2013120 \u79D2\uFF0C\u7A7A\u95F2\u65F6\u81EA\u52A8\u9000\u907F\u964D\u4F4E\u9891\u7387\u3002",
                children: [
                  /* @__PURE__ */ u3(
                    "input",
                    {
                      id: "personal-interval",
                      class: "input personal-interval-input",
                      type: "number",
                      min: "5",
                      max: "120",
                      value: Number.isNaN(draft.personalPollIntervalSec) ? "" : draft.personalPollIntervalSec,
                      "aria-invalid": !validInterval,
                      onInput: (e3) => onDraftChange({ personalPollIntervalSec: e3.currentTarget.valueAsNumber })
                    }
                  ),
                  !validInterval ? /* @__PURE__ */ u3(Alert, { children: "\u8F6E\u8BE2\u95F4\u9694\u8BF7\u586B\u5199 5\u2013120 \u4E4B\u95F4\u7684\u6574\u6570\u3002" }) : null
                ]
              }
            )
          ]
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u4F1A\u8BDD\u767D\u540D\u5355",
          description: "\u6309 chat_id \u9010\u6761\u914D\u7F6E\u76D1\u542C\u8303\u56F4\u4E0E\u56DE\u590D\u8EAB\u4EFD\u3002",
          actions: /* @__PURE__ */ u3("button", { type: "button", class: "btn btn-sm", onClick: addRule, children: "\u6DFB\u52A0\u4F1A\u8BDD" }),
          children: !rules.length ? /* @__PURE__ */ u3(
            EmptyState,
            {
              title: "\u5C1A\u672A\u76D1\u542C\u4EFB\u4F55\u4F1A\u8BDD",
              hint: "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u6DFB\u52A0\u4F1A\u8BDD\u300D\uFF0C\u6309 chat_id \u9010\u6761\u914D\u7F6E\u89E6\u53D1\u4E0E\u56DE\u590D\u65B9\u5F0F\u3002"
            }
          ) : /* @__PURE__ */ u3("div", { class: "stack-sm", children: rules.map((rule, i3) => {
            const isOpen = expandedSet.has(i3);
            const typeLabel = rule.chatType === "p2p" ? "\u79C1\u804A" : "\u7FA4\u804A";
            const followLabel = FOLLOWUP_LABEL[rule.followUp ?? "owner"];
            return /* @__PURE__ */ u3("div", { class: "personal-rule", children: [
              /* @__PURE__ */ u3("div", { class: "personal-rule-head", children: [
                /* @__PURE__ */ u3(
                  "button",
                  {
                    type: "button",
                    class: "personal-rule-toggle",
                    "aria-expanded": isOpen,
                    onClick: () => toggleRule(i3),
                    children: [
                      /* @__PURE__ */ u3("span", { class: `personal-rule-caret ${isOpen ? "is-open" : ""}`, children: "\u25B8" }),
                      /* @__PURE__ */ u3("span", { class: "personal-rule-summary", children: [
                        /* @__PURE__ */ u3("span", { class: "personal-rule-title", children: rule.chatId.trim() || `\u4F1A\u8BDD ${i3 + 1}\uFF08\u672A\u586B\u5199\uFF09` }),
                        /* @__PURE__ */ u3("span", { class: "personal-rule-meta", children: [
                          typeLabel,
                          " \xB7 ",
                          REPLY_AS_LABEL[rule.replyAs],
                          " \xB7 ",
                          followLabel
                        ] })
                      ] })
                    ]
                  }
                ),
                /* @__PURE__ */ u3(
                  "button",
                  {
                    class: "btn btn-sm personal-rule-remove",
                    type: "button",
                    onClick: () => removeRule(i3),
                    children: "\u79FB\u9664"
                  }
                )
              ] }),
              isOpen ? /* @__PURE__ */ u3("div", { class: "personal-rule-body", children: [
                /* @__PURE__ */ u3(Field, { label: "\u4F1A\u8BDD chat_id", htmlFor: `personal-chat-${i3}`, children: /* @__PURE__ */ u3(
                  "input",
                  {
                    id: `personal-chat-${i3}`,
                    class: "input mono",
                    "aria-label": "chat_id",
                    value: rule.chatId,
                    placeholder: "oc_group_example",
                    onInput: (e3) => update(i3, { chatId: e3.currentTarget.value })
                  }
                ) }),
                /* @__PURE__ */ u3("div", { class: "personal-options", children: [
                  /* @__PURE__ */ u3(Field, { label: "\u4F1A\u8BDD\u7C7B\u578B", htmlFor: `personal-type-${i3}`, children: /* @__PURE__ */ u3("div", { class: "select-wrap", children: [
                    /* @__PURE__ */ u3(
                      "select",
                      {
                        id: `personal-type-${i3}`,
                        class: "select",
                        "aria-label": "\u4F1A\u8BDD\u7C7B\u578B",
                        value: rule.chatType,
                        onChange: (e3) => update(i3, {
                          chatType: e3.currentTarget.value
                        }),
                        children: [
                          /* @__PURE__ */ u3("option", { value: "group", children: "\u7FA4\u804A" }),
                          /* @__PURE__ */ u3("option", { value: "p2p", children: "\u79C1\u804A" })
                        ]
                      }
                    ),
                    /* @__PURE__ */ u3(Chevron, {})
                  ] }) }),
                  /* @__PURE__ */ u3(Field, { label: "\u56DE\u590D\u8EAB\u4EFD", htmlFor: `personal-reply-${i3}`, children: /* @__PURE__ */ u3("div", { class: "select-wrap", children: [
                    /* @__PURE__ */ u3(
                      "select",
                      {
                        id: `personal-reply-${i3}`,
                        class: "select",
                        "aria-label": "\u56DE\u590D\u8EAB\u4EFD",
                        value: rule.replyAs,
                        onChange: (e3) => update(i3, {
                          replyAs: e3.currentTarget.value
                        }),
                        children: [
                          /* @__PURE__ */ u3("option", { value: "bot", children: "Bot \u8BDD\u9898" }),
                          /* @__PURE__ */ u3("option", { value: "owner-dm", children: "\u4EC5\u79C1\u804A\u6211" }),
                          /* @__PURE__ */ u3("option", { value: "user", children: "\u672C\u4EBA\u8BDD\u9898" })
                        ]
                      }
                    ),
                    /* @__PURE__ */ u3(Chevron, {})
                  ] }) }),
                  /* @__PURE__ */ u3(Field, { label: "\u8BDD\u9898\u7EED\u804A", htmlFor: `personal-followup-${i3}`, children: /* @__PURE__ */ u3("div", { class: "select-wrap", children: [
                    /* @__PURE__ */ u3(
                      "select",
                      {
                        id: `personal-followup-${i3}`,
                        class: "select",
                        "aria-label": "\u8BDD\u9898\u7EED\u804A",
                        value: rule.followUp ?? "owner",
                        onChange: (e3) => update(i3, {
                          followUp: e3.currentTarget.value
                        }),
                        children: [
                          /* @__PURE__ */ u3("option", { value: "owner", children: "\u8BDD\u9898\u5185\u81EA\u52A8\u7EED\u804A" }),
                          /* @__PURE__ */ u3("option", { value: "explicit", children: "\u6BCF\u6B21\u9700 @" })
                        ]
                      }
                    ),
                    /* @__PURE__ */ u3(Chevron, {})
                  ] }) })
                ] }),
                /* @__PURE__ */ u3("p", { class: "field-hint", children: REPLY_AS_HINT[rule.replyAs] }),
                rule.chatType === "p2p" ? /* @__PURE__ */ u3(
                  Field,
                  {
                    label: "\u79C1\u804A\u524D\u7F00\uFF08\u53EF\u9009\uFF09",
                    htmlFor: `personal-prefix-${i3}`,
                    hint: "\u672B\u5C3E\u7A7A\u683C\u4F1A\u4FDD\u7559\uFF0C\u7528\u4E8E\u533A\u5206\u666E\u901A\u81EA\u804A\u4E0E\u89E6\u53D1\u6307\u4EE4\u3002",
                    children: /* @__PURE__ */ u3(
                      "input",
                      {
                        id: `personal-prefix-${i3}`,
                        class: "input",
                        "aria-label": "\u79C1\u804A\u524D\u7F00",
                        placeholder: "/orca ",
                        value: rule.p2pPrefix ?? "",
                        onInput: (e3) => update(i3, { p2pPrefix: e3.currentTarget.value })
                      }
                    )
                  }
                ) : null
              ] }) : null
            ] }, i3);
          }) })
        }
      )
    ] });
  }

  // src/panel/settings.tsx
  var POLLER_LABEL = {
    running: "\u8FD0\u884C\u4E2D",
    error: "\u5F02\u5E38",
    off: "\u5DF2\u5173\u95ED"
  };
  function Settings(props) {
    const { config, status, draft, textDirty, busy } = props;
    const [showDetails, setShowDetails] = d2(false);
    const state = status?.state ?? "disconnected";
    const pollerState = status?.pollerState ?? "off";
    const showPoller = config.personalSelfAtEnabled || pollerState !== "off";
    const connected = state === "connected" || state === "connecting";
    const missingCredentials = !config.appId.trim() || !config.hasSecret;
    const savedDmCount = config.dmAllowlist.length;
    const savedGroupCount = config.groupAllowlist.length;
    const savedGroupSenderCount = config.groupSenderAllowlist.length;
    const accessDirty = dirtyTextKeys(draft, config).length > 0;
    const personalDirty = Object.keys(dirtyPersonalFields(draft, config)).length > 0;
    const badgeTone = state === "error" || pollerState === "error" ? "is-danger" : state === "connected" ? "is-online" : state === "connecting" ? "is-connecting" : "is-idle";
    return /* @__PURE__ */ u3("div", { class: "stack", children: [
      /* @__PURE__ */ u3("section", { class: "status-hero", children: [
        /* @__PURE__ */ u3("div", { class: "status-hero-top", children: [
          /* @__PURE__ */ u3("div", { class: "status-hero-ident", children: [
            /* @__PURE__ */ u3("span", { class: `status-avatar ${badgeTone}`, "aria-hidden": "true", children: /* @__PURE__ */ u3(BrandMark, {}) }),
            /* @__PURE__ */ u3("div", { class: "status-hero-text", children: [
              /* @__PURE__ */ u3("div", { class: "status-hero-title-row", children: [
                /* @__PURE__ */ u3("span", { class: "status-hero-title", children: "\u98DE\u4E66\u4E2A\u4EBA\u6865\u63A5" }),
                textDirty ? /* @__PURE__ */ u3("span", { class: "badge badge-warn", children: "\u672A\u4FDD\u5B58" }) : null
              ] }),
              /* @__PURE__ */ u3("div", { class: "status-hero-sub", children: [
                /* @__PURE__ */ u3("span", { children: [
                  "\u673A\u5668\u4EBA",
                  CONNECTION_LABEL[state]
                ] }),
                showPoller ? /* @__PURE__ */ u3(S, { children: [
                  /* @__PURE__ */ u3("span", { class: "meta-sep", children: "\xB7" }),
                  /* @__PURE__ */ u3("span", { children: [
                    "\u4E2A\u4EBA\u81EA @ ",
                    POLLER_LABEL[pollerState]
                  ] })
                ] }) : null
              ] })
            ] })
          ] }),
          /* @__PURE__ */ u3("div", { class: "hero-actions", children: [
            /* @__PURE__ */ u3(
              "button",
              {
                type: "button",
                class: `btn btn-sm ${connected ? "btn-soft-neutral" : "btn-primary"}`,
                disabled: busy || missingCredentials,
                title: missingCredentials ? "\u5148\u586B\u5199 App ID \u5E76\u4FDD\u5B58 App Secret" : void 0,
                onClick: props.onConnect,
                children: connected ? "\u91CD\u8FDE" : "\u8FDE\u63A5"
              }
            ),
            connected ? /* @__PURE__ */ u3(
              "button",
              {
                type: "button",
                class: "btn btn-sm btn-soft-neutral",
                disabled: busy,
                onClick: props.onDisconnect,
                children: "\u65AD\u5F00"
              }
            ) : null
          ] })
        ] }),
        /* @__PURE__ */ u3("div", { class: "status-meta-bar", children: [
          /* @__PURE__ */ u3("span", { class: "status-meta-summary", children: [
            /* @__PURE__ */ u3("span", { children: [
              "\u4E3B Bot ",
              /* @__PURE__ */ u3("strong", { children: draft.botName || "\u672A\u9009\u62E9" })
            ] }),
            /* @__PURE__ */ u3("span", { class: "meta-sep", children: "\xB7" }),
            /* @__PURE__ */ u3("span", { children: [
              "\u79C1\u804A ",
              savedDmCount,
              " \u4EBA"
            ] }),
            /* @__PURE__ */ u3("span", { class: "meta-sep", children: "\xB7" }),
            /* @__PURE__ */ u3("span", { children: config.groupsEnabled ? `\u7FA4\u804A ${savedGroupCount} \u7FA4` : "\u7FA4\u804A\u5DF2\u5173\u95ED" })
          ] }),
          /* @__PURE__ */ u3(
            "button",
            {
              type: "button",
              class: "link-btn",
              "aria-expanded": showDetails,
              onClick: () => setShowDetails((v3) => !v3),
              children: showDetails ? "\u6536\u8D77" : "\u8BE6\u60C5"
            }
          )
        ] }),
        showDetails ? /* @__PURE__ */ u3("div", { class: "summary", children: [
          /* @__PURE__ */ u3("span", { class: "summary-item", children: [
            /* @__PURE__ */ u3("span", { class: "summary-key", children: "\u5E94\u7528 ID" }),
            /* @__PURE__ */ u3("span", { class: "summary-value mono", children: config.appId || draft.appId || "\u672A\u914D\u7F6E" })
          ] }),
          /* @__PURE__ */ u3("span", { class: "summary-item", children: [
            /* @__PURE__ */ u3("span", { class: "summary-key", children: "\u5F00\u653E\u5E73\u53F0" }),
            /* @__PURE__ */ u3("span", { class: "summary-value", children: DOMAIN_LABEL[config.domain] })
          ] }),
          /* @__PURE__ */ u3("span", { class: "summary-item", children: [
            /* @__PURE__ */ u3("span", { class: "summary-key", children: "\u7FA4\u53D1\u9001\u8005\u767D\u540D\u5355" }),
            /* @__PURE__ */ u3("span", { class: "summary-value", children: [
              savedGroupSenderCount,
              " \u4EBA"
            ] })
          ] })
        ] }) : null,
        missingCredentials ? /* @__PURE__ */ u3("p", { class: "field-hint", children: [
          config.appId.trim() ? "App Secret \u672A\u4FDD\u5B58\u3002" : "App ID \u672A\u4FDD\u5B58\u3002",
          "Bot \u529F\u80FD\u9700\u8865\u5168\u51ED\u636E\uFF1B\u4E2A\u4EBA\u81EA @ \u53EF\u72EC\u7ACB\u8FD0\u884C\u3002"
        ] }) : null,
        status?.error ? /* @__PURE__ */ u3(Alert, { children: [
          "\u6700\u8FD1\u9519\u8BEF\uFF1A",
          status.error
        ] }) : null,
        props.error ? /* @__PURE__ */ u3(Alert, { children: props.error }) : null
      ] }),
      /* @__PURE__ */ u3("nav", { class: "tabs", role: "tablist", "aria-label": "\u8BBE\u7F6E", children: [
        ["connect", "\u8FDE\u63A5", false],
        ["access", "\u8BBF\u95EE\u63A7\u5236", accessDirty],
        ["personal", "\u4E2A\u4EBA\u81EA @", personalDirty],
        ["app", "\u5E94\u7528", false]
      ].map(([id, label, isDirty]) => /* @__PURE__ */ u3(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": props.tab === id,
          "aria-label": isDirty ? `${label}\uFF08\u672A\u4FDD\u5B58\uFF09` : void 0,
          class: `tab ${props.tab === id ? "is-active" : ""}`,
          onClick: () => props.onTab(id),
          children: [
            label,
            isDirty ? /* @__PURE__ */ u3("span", { class: "tab-dot", "aria-hidden": "true" }) : null
          ]
        },
        id
      )) }),
      props.tab === "connect" ? /* @__PURE__ */ u3(
        ConnectionTab,
        {
          draft,
          bots: props.bots,
          botsError: props.botsError,
          botsLoading: props.botsLoading,
          busy,
          onDraftChange: props.onDraftChange,
          onAutoSave: props.onAutoSave,
          onToggleMeetingExcluded: props.onToggleMeetingExcluded,
          onRefreshBots: props.onRefreshBots
        }
      ) : null,
      props.tab === "access" ? /* @__PURE__ */ u3(
        AccessTab,
        {
          config,
          status,
          draft,
          busy,
          onDraftChange: props.onDraftChange,
          onAutoSave: props.onAutoSave,
          onAllowRefused: props.onAllowRefused
        }
      ) : null,
      props.tab === "personal" ? /* @__PURE__ */ u3(PersonalTab, { draft, status, onDraftChange: props.onDraftChange }) : null,
      props.tab === "app" ? /* @__PURE__ */ u3(
        ApplicationTab,
        {
          config,
          draft,
          authMethod: props.authMethod,
          onReauthorize: props.onReauthorize,
          onManualSetup: props.onManualSetup,
          onClearSecret: props.onClearSecret
        }
      ) : null,
      /* @__PURE__ */ u3("p", { class: "footnote", children: "\u652F\u6301\u6587\u672C\u3001\u5F15\u7528\u56DE\u590D\u4E0E\u5408\u5E76\u8F6C\u53D1\uFF1B\u56FE\u7247/\u6587\u4EF6\u4EC5\u663E\u793A\u5360\u4F4D\u8BF4\u660E\uFF0C\u4E0D\u4E0B\u8F7D\u5185\u5BB9\u3002\u957F\u56DE\u590D\u6309 4000 \u5B57\u7B26\u5206\u6BB5\uFF1B\u5378\u8F7D\u63D2\u4EF6\u4F1A\u5220\u9664\u5DF2\u4FDD\u5B58\u5BC6\u94A5\u4E0E\u6620\u5C04\u3002" })
    ] });
  }

  // src/panel/setup.tsx
  function formatExpiry(expireIn) {
    if (!expireIn || !Number.isFinite(expireIn)) return "\u94FE\u63A5\u6709\u65F6\u6548\uFF0C\u8FC7\u671F\u540E\u8BF7\u91CD\u65B0\u751F\u6210\u3002";
    if (expireIn < 120) return `\u94FE\u63A5\u7EA6 ${Math.max(1, Math.round(expireIn))} \u79D2\u5185\u6709\u6548\u3002`;
    return `\u94FE\u63A5\u7EA6 ${Math.ceil(expireIn / 60)} \u5206\u949F\u5185\u6709\u6548\u3002`;
  }
  function Setup(props) {
    const { status, tab, onTab, onOpenPersonal } = props;
    const state = status?.state ?? "disconnected";
    return /* @__PURE__ */ u3("div", { class: "stack", children: [
      /* @__PURE__ */ u3("section", { class: "hero", children: [
        /* @__PURE__ */ u3("h1", { class: "hero-title", children: "\u8FDE\u63A5\u98DE\u4E66" }),
        /* @__PURE__ */ u3("p", { class: "hero-lead", children: "\u5C06\u98DE\u4E66 / Lark \u6D88\u606F\u6865\u63A5\u5230\u672C\u673A Orca Bot\u3002App Secret \u4EC5\u5199\u5165\u7CFB\u7EDF\u5BC6\u94A5\u5E93\uFF0C\u4E0D\u843D\u660E\u6587\u3002" }),
        /* @__PURE__ */ u3("ol", { class: "stepper", "aria-label": "\u63A5\u5165\u6B65\u9AA4", children: [
          /* @__PURE__ */ u3("li", { class: "stepper-item is-current", children: [
            /* @__PURE__ */ u3("span", { class: "step-index", children: "1" }),
            /* @__PURE__ */ u3("span", { children: "\u63A5\u5165\u5E94\u7528" })
          ] }),
          /* @__PURE__ */ u3("li", { class: "stepper-sep", "aria-hidden": "true", children: "\u203A" }),
          /* @__PURE__ */ u3("li", { class: "stepper-item", children: [
            /* @__PURE__ */ u3("span", { class: "step-index", children: "2" }),
            /* @__PURE__ */ u3("span", { children: "\u9009\u62E9 Bot" })
          ] }),
          /* @__PURE__ */ u3("li", { class: "stepper-sep", "aria-hidden": "true", children: "\u203A" }),
          /* @__PURE__ */ u3("li", { class: "stepper-item", children: [
            /* @__PURE__ */ u3("span", { class: "step-index", children: "3" }),
            /* @__PURE__ */ u3("span", { children: "\u914D\u7F6E\u8BBF\u95EE" })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u63A5\u5165\u98DE\u4E66\u5E94\u7528",
          description: "\u63A8\u8350\u626B\u7801\u4E00\u952E\u521B\u5EFA\u5E76\u6388\u6743\uFF1B\u5DF2\u6709\u81EA\u5EFA\u5E94\u7528\u6216\u79DF\u6237\u53D7\u9650\u65F6\u53EF\u624B\u52A8\u586B\u5199\u3002",
          actions: /* @__PURE__ */ u3(StatusPill, { tone: CONNECTION_TONE[state], dot: true, children: CONNECTION_LABEL[state] }),
          children: [
            /* @__PURE__ */ u3("div", { class: "subtabs", role: "tablist", "aria-label": "\u63A5\u5165\u65B9\u5F0F", children: [
              /* @__PURE__ */ u3(
                "button",
                {
                  type: "button",
                  role: "tab",
                  "aria-selected": tab === "qr",
                  class: `subtab ${tab === "qr" ? "is-active" : ""}`,
                  onClick: () => onTab("qr"),
                  children: "\u4E00\u952E\u6388\u6743\uFF08\u63A8\u8350\uFF09"
                }
              ),
              /* @__PURE__ */ u3(
                "button",
                {
                  type: "button",
                  role: "tab",
                  "aria-selected": tab === "manual",
                  class: `subtab ${tab === "manual" ? "is-active" : ""}`,
                  onClick: () => onTab("manual"),
                  children: "\u624B\u52A8\u586B\u5199"
                }
              )
            ] }),
            tab === "qr" ? /* @__PURE__ */ u3(QrForm, { ...props }) : /* @__PURE__ */ u3(ManualForm, { ...props })
          ]
        }
      ),
      /* @__PURE__ */ u3(
        Card,
        {
          title: "\u4EC5\u4F7F\u7528\u4E2A\u4EBA\u81EA @\uFF1F",
          description: "\u65E0\u9700\u521B\u5EFA\u98DE\u4E66\u5E94\u7528\uFF1A\u901A\u8FC7\u672C\u673A lark-cli \u7528\u6237\u6388\u6743\uFF0C\u5373\u53EF\u5728\u6307\u5B9A\u4F1A\u8BDD\u91CC\u81EA @ \u89E6\u53D1\u672C\u673A Bot\u3002",
          actions: /* @__PURE__ */ u3("button", { type: "button", class: "btn btn-sm", onClick: onOpenPersonal, children: "\u524D\u5F80\u914D\u7F6E" }),
          children: /* @__PURE__ */ u3("p", { class: "field-hint", children: "\u652F\u6301\u7FA4\u804A\u8BDD\u9898\u4E0E\u672C\u4EBA\u79C1\u804A\uFF0C\u540E\u7EED\u4E5F\u53EF\u968F\u65F6\u518D\u56DE\u6765\u7ED1\u5B9A\u98DE\u4E66\u5E94\u7528\u3002" })
        }
      ),
      /* @__PURE__ */ u3("p", { class: "footnote", children: "\u652F\u6301\u6587\u672C\u3001\u5F15\u7528\u56DE\u590D\u4E0E\u5408\u5E76\u8F6C\u53D1\uFF1B\u56FE\u7247/\u6587\u4EF6\u4EC5\u663E\u793A\u5360\u4F4D\u8BF4\u660E\uFF0C\u4E0D\u4E0B\u8F7D\u5185\u5BB9\u3002\u957F\u56DE\u590D\u6309 4000 \u5B57\u7B26\u5206\u6BB5\uFF1B\u5378\u8F7D\u63D2\u4EF6\u4F1A\u5220\u9664\u5DF2\u4FDD\u5B58\u5BC6\u94A5\u4E0E\u6620\u5C04\u3002" })
    ] });
  }
  function QrForm({
    qrDomain,
    onQrDomain,
    qr,
    busy,
    canOpenExternal,
    onStartQr,
    onCancelQr,
    onOpenAuthUrl
  }) {
    const session = qr.session;
    return /* @__PURE__ */ u3("div", { class: "stack-sm", children: [
      /* @__PURE__ */ u3("p", { class: "body-text", children: "\u626B\u7801\u540E\u4F1A\u5728\u4F60\u7684\u98DE\u4E66\u79DF\u6237\u91CC\u521B\u5EFA\u4E00\u4E2A\u5E94\u7528\uFF0C\u5E76\u5C1D\u8BD5\u9884\u586B\u6240\u9700\u6743\u9650\u4E0E\u4E8B\u4EF6\u3002App Secret \u53EA\u5199\u5165\u7CFB\u7EDF\u5BC6\u94A5\u5E93\uFF0C\u626B\u7801\u4EBA\u7684 open_id \u4F1A\u81EA\u52A8\u52A0\u5165 DM \u767D\u540D\u5355\u3002" }),
      /* @__PURE__ */ u3("div", { class: "field", children: [
        /* @__PURE__ */ u3("label", { class: "field-label", for: "qr-domain", children: "\u5F00\u653E\u5E73\u53F0" }),
        /* @__PURE__ */ u3("div", { class: "inline-controls", children: [
          /* @__PURE__ */ u3("div", { class: "select-wrap", children: [
            /* @__PURE__ */ u3(
              "select",
              {
                class: "select",
                id: "qr-domain",
                value: qrDomain,
                disabled: busy || qr.busy || session !== null,
                onChange: (event) => onQrDomain(event.currentTarget.value === "lark" ? "lark" : "feishu"),
                children: [
                  /* @__PURE__ */ u3("option", { value: "feishu", children: DOMAIN_LABEL.feishu }),
                  /* @__PURE__ */ u3("option", { value: "lark", children: DOMAIN_LABEL.lark })
                ]
              }
            ),
            /* @__PURE__ */ u3(Chevron, {})
          ] }),
          /* @__PURE__ */ u3("div", { class: "inline-action", children: [
            /* @__PURE__ */ u3("button", { type: "button", class: "btn btn-primary", disabled: busy || qr.busy, onClick: onStartQr, children: qr.busy ? "\u6B63\u5728\u751F\u6210\u2026" : "\u751F\u6210\u6388\u6743\u94FE\u63A5" }),
            /* @__PURE__ */ u3(StatusPill, { tone: QR_STATUS_TONE[qr.status], children: QR_STATUS_LABEL[qr.status] })
          ] })
        ] }),
        /* @__PURE__ */ u3("p", { class: "field-hint", children: "\u626B\u7801\u521B\u5EFA\u5230\u54EA\u4E2A\u5F00\u653E\u5E73\u53F0\u3002" })
      ] }),
      qr.error ? /* @__PURE__ */ u3(Alert, { children: qr.error }) : null,
      session ? /* @__PURE__ */ u3("div", { class: "qr-card", children: [
        session.qrDataUri ? /* @__PURE__ */ u3(
          "img",
          {
            class: "qr-img",
            src: session.qrDataUri,
            width: 260,
            height: 260,
            alt: "\u98DE\u4E66\u6388\u6743\u4E8C\u7EF4\u7801"
          }
        ) : /* @__PURE__ */ u3("p", { class: "qr-fallback", children: "\u4E8C\u7EF4\u7801\u6E32\u67D3\u5931\u8D25\uFF0C\u8BF7\u4F7F\u7528\u4E0B\u65B9\u7684\u6388\u6743\u94FE\u63A5\u3002" }),
        /* @__PURE__ */ u3("p", { class: "qr-caption", children: "\u7528\u624B\u673A\u98DE\u4E66\u626B\u63CF\u4E8C\u7EF4\u7801\uFF0C\u5E76\u5728\u624B\u673A\u4E0A\u786E\u8BA4\u6388\u6743" }),
        /* @__PURE__ */ u3("p", { class: "qr-expiry", children: formatExpiry(session.expireIn) }),
        /* @__PURE__ */ u3("div", { class: "actions", children: [
          canOpenExternal ? /* @__PURE__ */ u3(
            "button",
            {
              type: "button",
              class: "btn btn-primary",
              onClick: () => onOpenAuthUrl(session.authUrl),
              children: "\u5728\u6D4F\u89C8\u5668\u6253\u5F00\u6388\u6743\u9875"
            }
          ) : null,
          /* @__PURE__ */ u3("button", { type: "button", class: "btn", onClick: onCancelQr, disabled: qr.busy, children: "\u53D6\u6D88\u6388\u6743" })
        ] }),
        /* @__PURE__ */ u3("div", { class: "url-block", children: [
          /* @__PURE__ */ u3("span", { class: "field-label", children: "\u6388\u6743\u94FE\u63A5" }),
          /* @__PURE__ */ u3(
            "textarea",
            {
              class: "url-box",
              readOnly: true,
              rows: 3,
              value: session.authUrl,
              onFocus: (event) => event.currentTarget.select()
            }
          ),
          /* @__PURE__ */ u3("span", { class: "field-hint", children: "\u94FE\u63A5\u5305\u542B\u4E00\u6B21\u6027\u6388\u6743\u7801\uFF0C\u53EF\u9009\u4E2D\u590D\u5236\uFF1B\u4E0D\u8981\u5206\u4EAB\u7ED9\u4ED6\u4EBA\u3002" })
        ] })
      ] }) : null
    ] });
  }
  function ManualForm({
    config,
    draft,
    onDraftChange,
    busy,
    secretBusy,
    secretInput,
    onSecretInput,
    error,
    onSaveSecret,
    onClearSecret,
    onSaveAndEnter
  }) {
    const canEnter = draft.appId.trim() !== "" && config.hasSecret && !busy;
    return /* @__PURE__ */ u3("div", { class: "stack-sm", children: [
      /* @__PURE__ */ u3("p", { class: "body-text", children: "\u5728\u5F00\u653E\u5E73\u53F0\u521B\u5EFA\u4F01\u4E1A\u81EA\u5EFA\u5E94\u7528\uFF0C\u542F\u7528\u673A\u5668\u4EBA\u5E76\u53D1\u5E03\u540E\uFF0C\u628A App ID \u4E0E App Secret \u586B\u5230\u8FD9\u91CC\u3002 App Secret \u53EA\u5199\u5165\u7CFB\u7EDF\u5BC6\u94A5\u5E93\uFF0C\u9762\u677F\u4E0D\u4F1A\u8BFB\u56DE\u5B83\u3002" }),
      /* @__PURE__ */ u3(Field, { label: "App ID", htmlFor: "setup-app-id", hint: "\u5F62\u5982 cli_app_example\u3002", children: /* @__PURE__ */ u3(
        "input",
        {
          id: "setup-app-id",
          class: "input",
          value: draft.appId,
          placeholder: "cli_app_example",
          autocomplete: "off",
          spellcheck: false,
          onInput: (event) => onDraftChange({ appId: event.currentTarget.value })
        }
      ) }),
      /* @__PURE__ */ u3(
        Field,
        {
          label: "App Secret",
          htmlFor: "setup-app-secret",
          hint: config.hasSecret ? "\u5BC6\u94A5\u5DF2\u4FDD\u5B58\uFF1B\u7559\u7A7A\u5219\u4FDD\u6301\u4E0D\u53D8\u3002" : "\u4FDD\u5B58\u540E\u53EA\u5199\u5165\u7CFB\u7EDF\u5BC6\u94A5\u5E93\u3002",
          children: /* @__PURE__ */ u3(
            "input",
            {
              id: "setup-app-secret",
              class: "input",
              type: "password",
              value: secretInput,
              placeholder: config.hasSecret ? "\u5DF2\u4FDD\u5B58\uFF08\u4E0D\u663E\u793A\uFF09" : "\u672A\u4FDD\u5B58",
              autocomplete: "new-password",
              onInput: (event) => onSecretInput(event.currentTarget.value)
            }
          )
        }
      ),
      /* @__PURE__ */ u3(Field, { label: "\u5F00\u653E\u5E73\u53F0", htmlFor: "manual-domain", hint: "\u6240\u9009\u5E73\u53F0\u4F1A\u968F\u914D\u7F6E\u4E00\u8D77\u4FDD\u5B58\u3002", children: /* @__PURE__ */ u3("div", { class: "select-wrap", children: [
        /* @__PURE__ */ u3(
          "select",
          {
            class: "select",
            id: "manual-domain",
            value: draft.domain,
            onChange: (event) => onDraftChange({ domain: event.currentTarget.value === "lark" ? "lark" : "feishu" }),
            children: [
              /* @__PURE__ */ u3("option", { value: "feishu", children: DOMAIN_LABEL.feishu }),
              /* @__PURE__ */ u3("option", { value: "lark", children: DOMAIN_LABEL.lark })
            ]
          }
        ),
        /* @__PURE__ */ u3(Chevron, {})
      ] }) }),
      error ? /* @__PURE__ */ u3(Alert, { children: error }) : null,
      /* @__PURE__ */ u3("div", { class: "actions", children: [
        /* @__PURE__ */ u3(
          "button",
          {
            type: "button",
            class: "btn",
            disabled: busy || secretBusy || secretInput.trim() === "",
            onClick: onSaveSecret,
            children: "\u4FDD\u5B58\u5BC6\u94A5"
          }
        ),
        /* @__PURE__ */ u3(
          "button",
          {
            type: "button",
            class: "btn",
            disabled: busy || secretBusy || !config.hasSecret,
            onClick: onClearSecret,
            children: "\u6E05\u9664\u5BC6\u94A5"
          }
        ),
        /* @__PURE__ */ u3("span", { class: `secret-status ${config.hasSecret ? "is-saved" : ""}`, children: config.hasSecret ? "\u5BC6\u94A5\uFF1A\u5DF2\u4FDD\u5B58" : "\u5BC6\u94A5\uFF1A\u672A\u4FDD\u5B58" })
      ] }),
      /* @__PURE__ */ u3("div", { class: "actions", children: [
        /* @__PURE__ */ u3("button", { type: "button", class: "btn btn-primary", disabled: !canEnter, onClick: onSaveAndEnter, children: "\u4FDD\u5B58\u5E76\u8FDB\u5165\u8BBE\u7F6E" }),
        /* @__PURE__ */ u3("span", { class: "field-hint", children: draft.appId.trim() === "" ? "\u5148\u586B\u5199 App ID\u3002" : config.hasSecret ? "\u4FDD\u5B58\u5F53\u524D\u914D\u7F6E\u540E\u8FDB\u5165\u8BBE\u7F6E\u9875\u3002" : "\u5148\u4FDD\u5B58 App Secret\u3002" })
      ] })
    ] });
  }

  // src/panel/app.tsx
  var EMPTY_CONFIG = {
    ...DEFAULT_CONFIG,
    hasSecret: false
  };
  function App() {
    const [loading, setLoading] = d2(true);
    const [loadError, setLoadError] = d2(null);
    const [view, setView] = d2("setup");
    const [config, setConfig] = d2(EMPTY_CONFIG);
    const [status, setStatus] = d2(null);
    const [draft, setDraft] = d2(() => draftFromConfig(EMPTY_CONFIG));
    const [qrDomain, setQrDomain] = d2("feishu");
    const [qr, setQr] = d2(INITIAL_QR_STATE);
    const qrRef = A2(qr);
    const dispatchQr = q2((action) => {
      qrRef.current = qrReducer(qrRef.current, action);
      setQr(qrRef.current);
    }, []);
    const [setupTab, setSetupTab] = d2("qr");
    const [secretInput, setSecretInput] = d2("");
    const [setupError, setSetupError] = d2(null);
    const [secretBusy, setSecretBusy] = d2(false);
    const [settingsTab, setSettingsTab] = d2("connect");
    const [settingsError, setSettingsError] = d2(null);
    const [busy, setBusy] = d2(false);
    const [savingText, setSavingText] = d2(false);
    const [authMethod, setAuthMethod] = d2("\u672A\u914D\u7F6E");
    const [bots, setBots] = d2([]);
    const [botsError, setBotsError] = d2(null);
    const [botsLoading, setBotsLoading] = d2(false);
    const [confirmClear, setConfirmClear] = d2(false);
    const [pendingLeave, setPendingLeave] = d2(null);
    const [toast, setToast] = d2(null);
    const toastTimer = A2(null);
    const configRef = A2(config);
    const draftRef = A2(draft);
    const saveChain = A2(Promise.resolve());
    const savingTextRef = A2(false);
    const pendingDiscreteRef = A2(/* @__PURE__ */ new Map());
    const hotkeyState = A2({
      textDirty: false,
      busy: false,
      saveText: () => Promise.resolve(false)
    });
    const showToast = q2((text, tone = "info") => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast({ id: Date.now(), text, tone });
      toastTimer.current = setTimeout(() => setToast(null), 3200);
    }, []);
    h2(() => {
      return () => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
      };
    }, []);
    const refreshBots = q2(
      async (announce) => {
        setBotsLoading(true);
        try {
          const result = await request("bots.list");
          setBots(result.bots);
          setBotsError(result.error ?? null);
          if (announce) {
            if (result.error) showToast(`\u8BFB\u53D6 Bot \u5217\u8868\u5931\u8D25\uFF1A${result.error}`, "danger");
            else showToast(`\u5DF2\u5237\u65B0\uFF0C\u5171 ${result.bots.length} \u4E2A Bot\u3002`, "success");
          }
        } catch (error) {
          const message = describeError(error);
          setBotsError(message);
          if (announce) showToast(message, "danger");
        } finally {
          setBotsLoading(false);
        }
      },
      [showToast]
    );
    const commitConfig = q2((next) => {
      configRef.current = next;
      setConfig(next);
    }, []);
    const commitDraft = q2((next) => {
      draftRef.current = next;
      setDraft(next);
    }, []);
    const resetFromServer = q2(
      (next) => {
        commitConfig(next);
        commitDraft(draftFromConfig(next));
        setQrDomain(next.domain);
      },
      [commitConfig, commitDraft]
    );
    const mergeFromServer = q2(
      (next) => {
        const pending = new Set(pendingDiscreteRef.current.keys());
        const merged = mergeConfigIntoDraft(next, draftRef.current, configRef.current, pending);
        commitConfig(next);
        commitDraft(merged);
        setQrDomain(next.domain);
      },
      [commitConfig, commitDraft]
    );
    const mounted = A2(false);
    const loadInitial = q2(async () => {
      setLoadError(null);
      setLoading(true);
      try {
        const [configView, statusView] = await Promise.all([
          request("config.get"),
          request("status.get")
        ]);
        if (!mounted.current) return;
        resetFromServer(configView);
        setStatus(statusView);
        setView(configView.personalSelfAtEnabled ? "settings" : decideView(configView));
        setAuthMethod(configView.appId.trim() ? "\u5DF2\u914D\u7F6E" : "\u672A\u914D\u7F6E");
        setLoading(false);
        await refreshBots(false);
      } catch (error) {
        if (!mounted.current) return;
        setLoadError(describeError(error));
        setLoading(false);
      }
    }, [resetFromServer, refreshBots]);
    h2(() => {
      mounted.current = true;
      void loadInitial();
      return () => {
        mounted.current = false;
      };
    }, [loadInitial]);
    h2(() => {
      const frame2 = frameApi();
      if (!frame2) return;
      const subscriptions = [
        frame2.plugin.on("status.changed", (next) => setStatus(next)),
        frame2.plugin.on("config.changed", (next) => mergeFromServer(next)),
        frame2.plugin.on("qr.update", (event) => {
          if (event.sessionId !== qrRef.current.session?.sessionId) return;
          dispatchQr({ type: "update", event });
          if (event.status !== "success") return;
          setAuthMethod("\u4E00\u952E\u6388\u6743");
          setSetupError(null);
          showToast("\u6388\u6743\u6210\u529F\uFF0CApp Secret \u5DF2\u4FDD\u5B58\u5230\u7CFB\u7EDF\u5BC6\u94A5\u5E93", "success");
          void (async () => {
            try {
              const [nextConfig, nextStatus] = await Promise.all([
                request("config.get"),
                request("status.get")
              ]);
              mergeFromServer(nextConfig);
              setStatus(nextStatus);
              setView(decideView(nextConfig));
            } catch (error) {
              showToast(describeError(error), "danger");
            }
          })();
        })
      ];
      return () => {
        for (const subscription of subscriptions) subscription.dispose();
      };
    }, [dispatchQr, mergeFromServer, showToast]);
    h2(() => {
      return () => {
        const session = qrRef.current.session;
        if (session) void request("qr.cancel", { sessionId: session.sessionId }).catch(() => void 0);
      };
    }, []);
    const patchDraft = q2(
      (patch) => {
        commitDraft({ ...draftRef.current, ...patch });
      },
      [commitDraft]
    );
    const textDirtyGroups = T2(
      () => countDirtyTextKeys(draft, config),
      [draft, config]
    );
    const textDirty = textDirtyGroups > 0;
    const configured = config.appId.trim() !== "" && config.hasSecret;
    const canOpenExternal = Boolean(frameApi()?.shell);
    const refreshConfig = q2(async () => {
      const next = await request("config.get");
      mergeFromServer(next);
      return next;
    }, [mergeFromServer]);
    const refreshStatus = q2(async () => {
      try {
        setStatus(await request("status.get"));
      } catch {
      }
    }, []);
    const runExclusive = q2((task) => {
      const next = saveChain.current.then(task, task);
      saveChain.current = next.then(
        () => void 0,
        () => void 0
      );
      return next;
    }, []);
    const releasePending = q2((keys) => {
      for (const key of keys) {
        const count = pendingDiscreteRef.current.get(key) ?? 0;
        if (count <= 1) pendingDiscreteRef.current.delete(key);
        else pendingDiscreteRef.current.set(key, count - 1);
      }
    }, []);
    const enqueueSave = q2(
      (input, options = {}) => {
        return runExclusive(async () => {
          let released = false;
          const release = () => {
            if (released) return;
            released = true;
            releasePending(options.pendingKeys ?? []);
          };
          try {
            const payload = typeof input === "function" ? input() : input;
            if (!("meetingExcludedBotDelta" in payload)) {
              for (const key of PERSONAL_KEYS) {
                if (payload[key] === configRef.current[key]) delete payload[key];
              }
            }
            const saved = await request("config.save", payload);
            release();
            if (!saved.ok) {
              const message = saved.error ?? "\u4FDD\u5B58\u914D\u7F6E\u5931\u8D25\u3002";
              options.onFailure?.(message);
              return false;
            }
            await refreshConfig();
            await refreshStatus();
            if (options.successToast) showToast(options.successToast, "success");
            options.onSuccess?.();
            return true;
          } catch (error) {
            release();
            options.onFailure?.(describeError(error));
            return false;
          }
        });
      },
      [refreshConfig, refreshStatus, releasePending, runExclusive, showToast]
    );
    const commitOptimisticSave = q2(
      (patch, keys, buildPayload) => {
        for (const key of keys) {
          pendingDiscreteRef.current.set(key, (pendingDiscreteRef.current.get(key) ?? 0) + 1);
        }
        commitDraft({ ...draftRef.current, ...patch });
        setSettingsError(null);
        void enqueueSave(buildPayload, {
          successToast: "\u5DF2\u81EA\u52A8\u4FDD\u5B58",
          pendingKeys: keys,
          onFailure: (message) => {
            commitDraft(rollbackDiscreteDraft(draftRef.current, patch, configRef.current, keys));
            setSettingsError(message);
            showToast(message, "danger");
          }
        });
      },
      [commitDraft, enqueueSave, showToast]
    );
    const autoSave = q2(
      (patch) => {
        const keys = Object.keys(patch).filter(isDiscreteDraftKey);
        commitOptimisticSave(patch, keys, () => buildDiscreteSaveInput(configRef.current, patch));
      },
      [commitOptimisticSave]
    );
    const toggleMeetingExcluded = q2(
      (botName, excluded) => {
        const target = botName.trim();
        if (!target) return;
        const nextList = toggleBotName(draftRef.current.meetingExcludedBots, target, excluded);
        commitOptimisticSave({ meetingExcludedBots: nextList }, ["meetingExcludedBots"], () => ({
          meetingExcludedBotDelta: { bot: target, excluded }
        }));
      },
      [commitOptimisticSave]
    );
    const saveText = q2(() => {
      if (savingTextRef.current) return Promise.resolve(false);
      savingTextRef.current = true;
      setSavingText(true);
      setSettingsError(null);
      const clicked = draftRef.current;
      const saved = configRef.current;
      const patch = dirtyPersonalFields(clicked, saved);
      for (const key of dirtyTextKeys(clicked, saved)) patch[key] = clicked[key];
      return enqueueSave(
        () => buildTextSaveInput(configRef.current, { ...draftFromConfig(configRef.current), ...patch }),
        {
          successToast: "\u5DF2\u4FDD\u5B58",
          onSuccess: () => {
            const newer = dirtyPersonalFields(draftRef.current, clicked);
            commitDraft({ ...draftRef.current, ...personalFields(configRef.current), ...newer });
          },
          onFailure: (message) => {
            setSettingsError(message);
            showToast(message, "danger");
          }
        }
      ).finally(() => {
        savingTextRef.current = false;
        setSavingText(false);
      });
    }, [commitDraft, enqueueSave, showToast]);
    const revertText = q2(() => {
      commitDraft(revertTextDraft(draftRef.current, configRef.current));
    }, [commitDraft]);
    const allowRefused = q2(
      (refused) => {
        const field = textKeyForRefused(refused.kind);
        const before = draftRef.current[field];
        const nextDraft = appendRefusedToDraft(draftRef.current, refused.kind, refused.id);
        const appended = nextDraft[field];
        commitDraft(nextDraft);
        setSettingsError(null);
        return enqueueSave(() => buildRefusedSaveInput(configRef.current, refused.kind, refused.id), {
          successToast: "\u5DF2\u52A0\u5165\u767D\u540D\u5355\u5E76\u7ACB\u5373\u751F\u6548",
          onFailure: (message) => {
            if (draftRef.current[field] === appended) {
              commitDraft(withTextDraft(draftRef.current, field, before));
            }
            setSettingsError(message);
            showToast(message, "danger");
          }
        });
      },
      [commitDraft, enqueueSave, showToast]
    );
    const startQr = q2(async () => {
      if (qrRef.current.busy) return;
      dispatchQr({ type: "start" });
      setSetupError(null);
      try {
        const result = await request("qr.start", { domain: qrDomain });
        if (result.ok && result.sessionId && result.authUrl) {
          dispatchQr({
            type: "ready",
            session: {
              sessionId: result.sessionId,
              authUrl: result.authUrl,
              ...result.qrDataUri ? { qrDataUri: result.qrDataUri } : {},
              ...result.expireIn !== void 0 ? { expireIn: result.expireIn } : {}
            }
          });
        } else {
          dispatchQr({ type: "failed", error: result.error ?? "\u751F\u6210\u6388\u6743\u94FE\u63A5\u5931\u8D25\u3002" });
        }
      } catch (error) {
        dispatchQr({ type: "failed", error: describeError(error) });
      }
    }, [dispatchQr, qrDomain]);
    const cancelQr = q2(async () => {
      const session = qrRef.current.session;
      if (!session) return;
      dispatchQr({ type: "cancel-requested" });
      try {
        await request("qr.cancel", { sessionId: session.sessionId });
      } catch (error) {
        dispatchQr({ type: "failed", error: describeError(error) });
      }
    }, [dispatchQr]);
    const openAuthUrl = q2(
      (url) => {
        void (async () => {
          try {
            const opened = await openExternal(url);
            if (!opened) showToast("\u672A\u6253\u5F00\u6D4F\u89C8\u5668\uFF08\u53EF\u80FD\u5DF2\u53D6\u6D88\uFF09\u3002", "info");
          } catch (error) {
            showToast(describeError(error), "danger");
          }
        })();
      },
      [showToast]
    );
    const saveSecret = q2(async () => {
      const value = secretInput.trim();
      if (!value) {
        setSetupError("\u8BF7\u5148\u8F93\u5165 App Secret\u3002");
        return;
      }
      setSecretBusy(true);
      setSetupError(null);
      try {
        const result = await request("secret.set", { value });
        if (!result.ok) {
          setSetupError(result.error ?? "\u4FDD\u5B58\u5BC6\u94A5\u5931\u8D25\u3002");
          return;
        }
        commitConfig({ ...configRef.current, hasSecret: true });
        setSecretInput("");
        showToast("App Secret \u5DF2\u4FDD\u5B58\u5230\u7CFB\u7EDF\u5BC6\u94A5\u5E93\u3002", "success");
        await refreshStatus();
      } catch (error) {
        setSetupError(describeError(error));
      } finally {
        setSecretBusy(false);
      }
    }, [commitConfig, refreshStatus, secretInput, showToast]);
    const clearSecret = q2(async () => {
      setBusy(true);
      setSetupError(null);
      setSettingsError(null);
      try {
        const result = await request("secret.clear");
        if (!result.ok) {
          const message = result.error ?? "\u6E05\u9664\u5BC6\u94A5\u5931\u8D25\u3002";
          if (view === "setup") setSetupError(message);
          else setSettingsError(message);
          return;
        }
        commitConfig({ ...configRef.current, hasSecret: false });
        setConfirmClear(false);
        showToast("App Secret \u5DF2\u6E05\u9664\u3002", "success");
        await refreshStatus();
      } catch (error) {
        const message = describeError(error);
        if (view === "setup") setSetupError(message);
        else setSettingsError(message);
      } finally {
        setBusy(false);
      }
    }, [commitConfig, refreshStatus, showToast, view]);
    const saveAndEnter = q2(async () => {
      if (!draftRef.current.appId.trim()) return;
      setBusy(true);
      setSetupError(null);
      try {
        const payload = draftToInput(draftRef.current, dirtyPersonalFields(draftRef.current, configRef.current));
        if (JSON.stringify(payload.meetingExcludedBots) === JSON.stringify(configRef.current.meetingExcludedBots)) {
          delete payload.meetingExcludedBots;
        }
        const saved = await request("config.save", {
          ...payload,
          skipReconnect: true
        });
        if (!saved.ok) {
          setSetupError(saved.error ?? "\u4FDD\u5B58\u914D\u7F6E\u5931\u8D25\u3002");
          return;
        }
        await refreshConfig();
        setAuthMethod("\u624B\u52A8\u586B\u5199");
        setView("settings");
        setSettingsTab("connect");
        showToast("\u914D\u7F6E\u5DF2\u4FDD\u5B58\u3002", "success");
      } catch (error) {
        setSetupError(describeError(error));
      } finally {
        setBusy(false);
      }
    }, [refreshConfig, showToast]);
    const connect = q2(async () => {
      setBusy(true);
      setSettingsError(null);
      try {
        return await runExclusive(async () => {
          const payload = draftToInput(draftRef.current, dirtyPersonalFields(draftRef.current, configRef.current));
          if (JSON.stringify(payload.meetingExcludedBots) === JSON.stringify(configRef.current.meetingExcludedBots)) {
            delete payload.meetingExcludedBots;
          }
          const saved = await request("config.save", {
            ...payload,
            skipReconnect: true
          });
          if (!saved.ok) {
            setSettingsError(saved.error ?? "\u4FDD\u5B58\u914D\u7F6E\u5931\u8D25\u3002");
            return false;
          }
          await refreshConfig();
          const result = await request("bridge.connect");
          if (!result.ok) {
            setSettingsError(result.error ?? "\u8FDE\u63A5\u5931\u8D25\u3002");
            showToast(result.error ?? "\u8FDE\u63A5\u5931\u8D25\u3002", "danger");
            return false;
          }
          showToast("\u5DF2\u53D1\u8D77\u8FDE\u63A5\u3002", "success");
          await refreshStatus();
          return true;
        });
      } catch (error) {
        const message = describeError(error);
        setSettingsError(message);
        showToast(message, "danger");
        return false;
      } finally {
        setBusy(false);
      }
    }, [refreshConfig, refreshStatus, runExclusive, showToast]);
    const disconnect = q2(async () => {
      setBusy(true);
      setSettingsError(null);
      try {
        const result = await request("bridge.disconnect");
        if (!result.ok) {
          setSettingsError(result.error ?? "\u65AD\u5F00\u5931\u8D25\u3002");
          showToast(result.error ?? "\u65AD\u5F00\u5931\u8D25\u3002", "danger");
        } else {
          showToast("\u5DF2\u65AD\u5F00\u8FDE\u63A5\u3002", "success");
        }
        await refreshStatus();
      } catch (error) {
        const message = describeError(error);
        setSettingsError(message);
        showToast(message, "danger");
      } finally {
        setBusy(false);
      }
    }, [refreshStatus, showToast]);
    const performLeave = q2(
      (intent) => {
        if (intent === "connect") {
          void connect();
        } else if (intent === "disconnect") {
          void disconnect();
        } else if (intent === "reauthorize") {
          setSetupTab("qr");
          setSetupError(null);
          setView("setup");
        } else {
          setSetupTab("manual");
          setSetupError(null);
          setView("setup");
        }
      },
      [connect, disconnect]
    );
    const guardLeave = q2(
      (intent) => {
        if (textDirty) setPendingLeave(intent);
        else performLeave(intent);
      },
      [performLeave, textDirty]
    );
    const confirmLeaveSaving = q2(async () => {
      const intent = pendingLeave;
      if (!intent) return;
      const saved = intent === "connect" ? await connect() : await saveText();
      setPendingLeave(null);
      if (saved && intent !== "connect") performLeave(intent);
    }, [connect, pendingLeave, performLeave, saveText]);
    const confirmLeaveDiscarding = q2(() => {
      const intent = pendingLeave;
      if (!intent) return;
      setPendingLeave(null);
      commitDraft(revertTextDraft(draftRef.current, configRef.current));
      performLeave(intent);
    }, [commitDraft, pendingLeave, performLeave]);
    const busyAny = busy || savingText;
    hotkeyState.current = { textDirty, busy: busyAny, saveText };
    h2(() => {
      if (view !== "settings") return;
      const onKeyDown = (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
        if (event.key.toLowerCase() !== "s") return;
        event.preventDefault();
        const latest = hotkeyState.current;
        if (latest.textDirty && !latest.busy) void latest.saveText();
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [view]);
    const state = status?.state ?? "disconnected";
    const connected = state === "connected" || state === "connecting";
    const topbarState = /* @__PURE__ */ u3(StatusPill, { tone: CONNECTION_TONE[state], dot: true, children: CONNECTION_LABEL[state] });
    return /* @__PURE__ */ u3("div", { class: "app", children: [
      /* @__PURE__ */ u3("header", { class: "topbar", children: [
        /* @__PURE__ */ u3("div", { class: "brand", children: [
          /* @__PURE__ */ u3("span", { class: "brand-icon", children: /* @__PURE__ */ u3(BrandMark, {}) }),
          /* @__PURE__ */ u3("span", { class: "brand-name", children: "Feishu Bridge Personal" })
        ] }),
        /* @__PURE__ */ u3("div", { class: "topbar-actions", children: view === "setup" ? /* @__PURE__ */ u3(S, { children: [
          /* @__PURE__ */ u3(
            "button",
            {
              type: "button",
              class: "btn btn-sm",
              onClick: () => {
                setSettingsTab(configured ? "connect" : "personal");
                setView("settings");
              },
              children: configured ? "\u8FD4\u56DE\u8BBE\u7F6E" : "\u4E2A\u4EBA\u81EA @"
            }
          ),
          topbarState
        ] }) : null })
      ] }),
      /* @__PURE__ */ u3("main", { class: `content ${view === "settings" && textDirty ? "has-save-bar" : ""}`, children: loading ? /* @__PURE__ */ u3("div", { class: "stack", children: [
        /* @__PURE__ */ u3(Skeleton, { width: "46%", height: "26px" }),
        /* @__PURE__ */ u3(Skeleton, { width: "100%", height: "92px" }),
        /* @__PURE__ */ u3(Skeleton, { width: "100%", height: "180px" }),
        /* @__PURE__ */ u3(Skeleton, { width: "82%", height: "120px" })
      ] }) : loadError ? /* @__PURE__ */ u3("div", { class: "stack", children: [
        /* @__PURE__ */ u3(Alert, { children: loadError }),
        /* @__PURE__ */ u3("button", { type: "button", class: "btn", onClick: () => void loadInitial(), children: "\u91CD\u8BD5" })
      ] }) : view === "setup" ? /* @__PURE__ */ u3(
        Setup,
        {
          config,
          status,
          draft,
          onDraftChange: patchDraft,
          tab: setupTab,
          onTab: (tab) => {
            setSetupTab(tab);
            setSetupError(null);
          },
          qrDomain,
          onQrDomain: setQrDomain,
          qr,
          busy: busy || secretBusy,
          secretBusy,
          secretInput,
          onSecretInput: setSecretInput,
          error: setupError,
          canOpenExternal,
          onStartQr: () => void startQr(),
          onCancelQr: () => void cancelQr(),
          onOpenAuthUrl: openAuthUrl,
          onSaveSecret: () => void saveSecret(),
          onClearSecret: () => setConfirmClear(true),
          onSaveAndEnter: () => void saveAndEnter(),
          onOpenPersonal: () => {
            setSettingsTab("personal");
            setView("settings");
          }
        }
      ) : /* @__PURE__ */ u3(
        Settings,
        {
          config,
          status,
          draft,
          onDraftChange: patchDraft,
          onAutoSave: autoSave,
          onToggleMeetingExcluded: toggleMeetingExcluded,
          textDirty,
          bots,
          botsError,
          botsLoading,
          tab: settingsTab,
          onTab: setSettingsTab,
          busy,
          authMethod,
          error: settingsError,
          onConnect: () => guardLeave("connect"),
          onDisconnect: () => guardLeave("disconnect"),
          onRefreshBots: () => void refreshBots(true),
          onReauthorize: () => guardLeave("reauthorize"),
          onManualSetup: () => guardLeave("manual"),
          onClearSecret: () => setConfirmClear(true),
          onAllowRefused: allowRefused
        }
      ) }),
      view === "settings" && textDirty ? /* @__PURE__ */ u3("div", { class: "save-bar", role: "region", "aria-label": "\u672A\u4FDD\u5B58\u7684\u8BBE\u7F6E\u66F4\u6539", children: /* @__PURE__ */ u3("div", { class: "save-bar-inner", children: [
        /* @__PURE__ */ u3("span", { class: "save-bar-text", children: [
          "\u8BBE\u7F6E\u6709 ",
          textDirtyGroups,
          " \u9879\u672A\u4FDD\u5B58\u66F4\u6539"
        ] }),
        /* @__PURE__ */ u3("div", { class: "save-bar-actions", children: [
          /* @__PURE__ */ u3("button", { type: "button", class: "btn btn-sm", disabled: busyAny, onClick: revertText, children: "\u64A4\u9500" }),
          /* @__PURE__ */ u3(
            "button",
            {
              type: "button",
              class: "btn btn-primary btn-sm",
              disabled: busyAny,
              onClick: () => void saveText(),
              children: "\u4FDD\u5B58\u66F4\u6539"
            }
          )
        ] })
      ] }) }) : null,
      pendingLeave ? /* @__PURE__ */ u3(
        Modal,
        {
          title: "\u8BBE\u7F6E\u6709\u672A\u4FDD\u5B58\u7684\u66F4\u6539",
          confirmLabel: pendingLeave === "connect" && connected ? "\u4FDD\u5B58\u5E76\u91CD\u8FDE" : "\u4FDD\u5B58\u5E76\u7EE7\u7EED",
          secondaryLabel: "\u653E\u5F03\u66F4\u6539\u5E76\u7EE7\u7EED",
          busy: busyAny,
          onCancel: () => setPendingLeave(null),
          onSecondary: confirmLeaveDiscarding,
          onConfirm: () => void confirmLeaveSaving(),
          children: [
            "\u6709 ",
            textDirtyGroups,
            " \u9879\u8BBE\u7F6E\u4FEE\u6539\u5C1A\u672A\u4FDD\u5B58\u3002\u5148\u4FDD\u5B58\u8FD9\u4E9B\u66F4\u6539\uFF0C\u8FD8\u662F\u653E\u5F03\u5B83\u4EEC\u7EE7\u7EED\uFF1F"
          ]
        }
      ) : null,
      confirmClear ? /* @__PURE__ */ u3(
        Modal,
        {
          title: "\u6E05\u9664 App Secret\uFF1F",
          confirmLabel: busy ? "\u6B63\u5728\u6E05\u9664\u2026" : "\u6E05\u9664",
          danger: true,
          busy,
          onCancel: () => setConfirmClear(false),
          onConfirm: () => void clearSecret(),
          children: "\u5BC6\u94A5\u4F1A\u4ECE\u7CFB\u7EDF\u5BC6\u94A5\u5E93\u5220\u9664\uFF0CFeishu \u8FDE\u63A5\u5C06\u65E0\u6CD5\u7EE7\u7EED\u4F7F\u7528\u3002\u767D\u540D\u5355\u3001Bot \u9009\u62E9\u7B49\u5176\u4ED6\u914D\u7F6E\u4F1A\u4FDD\u7559\u3002"
        }
      ) : null,
      toast ? /* @__PURE__ */ u3(Toast, { text: toast.text, tone: toast.tone, lifted: view === "settings" && textDirty }) : null
    ] });
  }

  // src/panel/index.tsx
  function showFatal(message) {
    const root2 = document.getElementById("root");
    if (!root2) return;
    const box = document.createElement("div");
    box.className = "fatal";
    const title = document.createElement("strong");
    title.textContent = "Feishu Bridge Personal \u9762\u677F\u65E0\u6CD5\u6253\u5F00";
    const detail = document.createElement("p");
    detail.textContent = message;
    box.append(title, detail);
    root2.replaceChildren(box);
  }
  function applyTheme(colorScheme) {
    const root2 = document.documentElement;
    root2.classList.toggle("dark", colorScheme === "dark");
    root2.classList.toggle("light", colorScheme !== "dark");
  }
  if (typeof window !== "undefined") {
    window.addEventListener("error", (event) => {
      if (event.target && event.target !== window) return;
      showFatal(String(event.error ?? event.message ?? "\u672A\u77E5\u9519\u8BEF"));
    });
  }
  var root = document.getElementById("root");
  var frame = frameApi();
  if (!root) {
  } else if (!frame) {
    showFatal(NO_FRAME_MESSAGE);
  } else {
    try {
      if (frame.document?.get) {
        void frame.document.get().catch(() => {
        });
      }
      frame.on("theme", ({ colorScheme }) => applyTheme(colorScheme));
      root.replaceChildren();
      R(/* @__PURE__ */ u3(App, {}), root);
    } catch (error) {
      showFatal(String(error));
    }
  }
})();
