// Zemberek bağımsız çalıştırıcı: tuval panosunun şablonunu ({{ }} delikleri, sc-if, sc-for)
// tarayıcıda canlı çizer ve bileşenin yaşam döngüsünü çağırır.
(function () {
  'use strict';

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(u) {
      const once = this.state;
      const p = typeof u === 'function' ? u(this.state, this.props) : u;
      this.state = Object.assign({}, this.state, p);
      if (this.__planla) this.__planla(once);
    }
  }
  window.DCLogic = DCLogic;

  const ifadeler = new Map();
  function ifade(kod) {
    let f = ifadeler.get(kod);
    if (!f) {
      f = new Function('s', 'with (s) { return (' + kod + '); }');
      ifadeler.set(kod, f);
    }
    return f;
  }
  const DELIK = /\{\{([\s\S]*?)\}\}/g;
  function parcala(metin) {
    const p = []; let son = 0, m;
    DELIK.lastIndex = 0;
    while ((m = DELIK.exec(metin))) {
      if (m.index > son) p.push(metin.slice(son, m.index));
      p.push({ f: ifade(m[1].trim()) });
      son = m.index + m[0].length;
    }
    if (son < metin.length) p.push(metin.slice(son));
    return p;
  }
  function deger(p, s) {
    try { return p.f(s); } catch (e) { return undefined; }
  }
  function birlestir(parcalar, s) {
    return parcalar.map((p) => { if (typeof p === 'string') return p; const v = deger(p, s); return v == null || v === false ? '' : String(v); }).join('');
  }

  // dugum agacini gezip guncelleyici listesi kurar. kapsam(): o anki degerler nesnesi
  function bagla(kok, kapsam, guncel) {
    const yigin = [];
    for (let c = kok.firstChild; c; c = c.nextSibling) yigin.push(c);
    while (yigin.length) {
      const d = yigin.shift();
      if (d.nodeType === 3) {
        if (d.data.indexOf('{{') < 0) continue;
        const pc = parcala(d.data); let once;
        d.data = '';
        guncel.push(() => { const v = birlestir(pc, kapsam()); if (v !== once) { d.data = v; once = v; } });
        continue;
      }
      if (d.nodeType !== 1) continue;
      const ad = d.tagName.toLowerCase();
      if (ad === 'sc-if') { kosul(d, kapsam, guncel); continue; }
      if (ad === 'sc-for') { liste(d, kapsam, guncel); continue; }
      nitelikler(d, kapsam, guncel);
      for (let c = d.firstChild; c; c = c.nextSibling) yigin.push(c);
    }
  }

  function nitelikler(el, kapsam, guncel) {
    for (const a of Array.from(el.attributes)) {
      const ad = a.name, metin = a.value;
      if (ad.indexOf('hint-') === 0) { el.removeAttribute(ad); continue; }
      if (metin.indexOf('{{') < 0) continue;
      el.removeAttribute(ad);
      const pc = parcala(metin);
      const tek = pc.length === 1 && typeof pc[0] !== 'string';
      if (ad === 'ref') {
        let verildi = null;
        guncel.push(() => { const f = deger(pc[0], kapsam()); if (typeof f === 'function' && verildi !== f) { verildi = f; f(el); } });
        continue;
      }
      if (ad.indexOf('on') === 0 && tek) {
        const olay = ad.slice(2).toLowerCase();
        let isleyici = null;
        el.addEventListener(olay, (e) => { if (typeof isleyici === 'function') isleyici(e); });
        guncel.push(() => { isleyici = deger(pc[0], kapsam()); });
        continue;
      }
      const metinsel = ad.indexOf('aria-') === 0 || ad.indexOf('data-') === 0;
      let once = {};
      guncel.push(() => {
        const s = kapsam();
        let v = tek ? deger(pc[0], s) : birlestir(pc, s);
        if (v === once) return;
        once = v;
        if (metinsel) { if (v == null) el.removeAttribute(ad); else el.setAttribute(ad, String(v)); return; }
        if (v === false || v == null) el.removeAttribute(ad);
        else if (v === true) el.setAttribute(ad, '');
        else el.setAttribute(ad, String(v));
      });
    }
  }

  function kosul(el, kapsam, guncel) {
    const pc = parcala(el.getAttribute('value') || 'false');
    const capa = document.createComment('sc-if');
    const kalip = document.createDocumentFragment();
    while (el.firstChild) kalip.appendChild(el.firstChild);
    el.parentNode.replaceChild(capa, el);
    let dugumler = null, ic = null;
    guncel.push(() => {
      const v = !!deger(pc[0], kapsam());
      if (v && !dugumler) {
        const f = kalip.cloneNode(true);
        ic = [];
        bagla(f, kapsam, ic);
        dugumler = Array.from(f.childNodes);
        capa.parentNode.insertBefore(f, capa.nextSibling);
      } else if (!v && dugumler) {
        dugumler.forEach((n) => n.remove());
        dugumler = null; ic = null;
      }
      if (ic) ic.forEach((g) => g());
    });
  }

  function liste(el, kapsam, guncel) {
    const pc = parcala(el.getAttribute('list') || '[]');
    const as = el.getAttribute('as') || 'item';
    const capa = document.createComment('sc-for');
    const kalip = document.createDocumentFragment();
    while (el.firstChild) kalip.appendChild(el.firstChild);
    el.parentNode.replaceChild(capa, el);
    const ogeler = [];
    let dizi = [];
    guncel.push(() => {
      const v = deger(pc[0], kapsam());
      dizi = Array.isArray(v) ? v : [];
      while (ogeler.length > dizi.length) ogeler.pop().dugumler.forEach((n) => n.remove());
      while (ogeler.length < dizi.length) {
        const n = ogeler.length;
        const f = kalip.cloneNode(true);
        const oge = { ic: [], dugumler: null };
        const altKapsam = () => { const o = Object.create(kapsam()); o[as] = dizi[n]; o.$index = n; return o; };
        bagla(f, altKapsam, oge.ic);
        oge.dugumler = Array.from(f.childNodes);
        const onceki = ogeler.length ? ogeler[ogeler.length - 1].dugumler : null;
        const sonra = onceki && onceki.length ? onceki[onceki.length - 1].nextSibling : capa.nextSibling;
        capa.parentNode.insertBefore(f, sonra);
        ogeler.push(oge);
      }
      ogeler.forEach((o) => o.ic.forEach((g) => g()));
    });
  }

  function baslat(Component, hedef, sablon, props) {
    const bilesen = new Component(props || {});
    let degerler = {};
    const kapsam = () => degerler;
    const guncel = [];
    const f = sablon.content.cloneNode(true);
    bagla(f, kapsam, guncel);
    let bekleyen = false, ilkOnce = null;
    const ciz = () => {
      degerler = bilesen.renderVals ? bilesen.renderVals() : {};
      for (let i = 0; i < guncel.length; i++) guncel[i]();
    };
    bilesen.__planla = (once) => {
      if (!bekleyen) { bekleyen = true; ilkOnce = once; queueMicrotask(() => {
        bekleyen = false;
        const o = ilkOnce; ilkOnce = null;
        ciz();
        if (bilesen.componentDidUpdate) bilesen.componentDidUpdate(bilesen.props, o);
      }); }
    };
    ciz();
    hedef.appendChild(f);
    for (let i = 0; i < guncel.length; i++) guncel[i]();
    if (bilesen.componentDidMount) bilesen.componentDidMount();
    window.addEventListener('pagehide', () => { if (bilesen.componentWillUnmount) bilesen.componentWillUnmount(); });
    return bilesen;
  }

  // 1600x900 sahneyi pencereye sigdir
  function sigdir(el, g, y) {
    const ayarla = () => {
      const k = Math.min(window.innerWidth / g, window.innerHeight / y);
      el.style.transform = 'scale(' + k + ')';
      el.style.left = Math.round((window.innerWidth - g * k) / 2) + 'px';
      el.style.top = Math.round((window.innerHeight - y * k) / 2) + 'px';
    };
    window.addEventListener('resize', ayarla);
    ayarla();
  }

  window.Zemberek = { baslat, sigdir };
})();
