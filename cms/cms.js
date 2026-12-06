/* Winspeed CMS loader — fills the page with content saved from the admin panel.
 * The static HTML in index.html stays as the fallback: if the database can't be
 * reached, visitors simply see the built-in content. */
(function () {
  "use strict";
  var C = window.WINSPEED_CMS;
  if (!C || !C.url || !C.key) return;

  var CACHE_KEY = "winspeed-cms-v1";
  var root = document.documentElement;

  /* ---------------- helpers ---------------- */
  var ALLOWED = { EM: 1, STRONG: 1, B: 1, I: 1, U: 1, BR: 1, SPAN: 1, A: 1, SMALL: 1, SUP: 1, SUB: 1 };
  var DROP = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, TEMPLATE: 1, NOSCRIPT: 1, SVG: 1, MATH: 1 };
  function safeUrl(u) {
    u = String(u || "").trim();
    if (/^(javascript|data|vbscript):/i.test(u.replace(/\s+/g, ""))) return "#";
    return u;
  }
  function sanitize(html) {
    var t = document.createElement("template");
    t.innerHTML = String(html == null ? "" : html);
    (function clean(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 1) {
          if (DROP[n.tagName]) { n.parentNode.removeChild(n); return; }
          if (!ALLOWED[n.tagName]) {
            // keep the text of unknown tags, drop the tag itself
            clean(n);
            while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n);
            n.parentNode.removeChild(n);
            return;
          }
          Array.prototype.slice.call(n.attributes).forEach(function (a) {
            var ok = a.name === "class" || (n.tagName === "A" && (a.name === "href" || a.name === "target" || a.name === "rel"));
            if (!ok) n.removeAttribute(a.name);
            else if (a.name === "href") n.setAttribute("href", safeUrl(a.value));
          });
          clean(n);
        } else if (n.nodeType !== 3) {
          n.parentNode.removeChild(n);
        }
      });
    })(t.content);
    return t.innerHTML;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function attr(s) { return esc(safeUrl(s)); }
  function youtubeEmbed(u) {
    u = String(u || "").trim();
    var m = u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{6,})/);
    return m ? "https://www.youtube.com/embed/" + m[1] + "?rel=0" : u;
  }
  var ARROW = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------------- page text, images, lists ---------------- */
  function applyContent(rows) {
    if (!rows || !rows.length) return;
    var map = {};
    rows.forEach(function (r) { map[r.key] = r.value; });

    document.querySelectorAll("[data-cms]").forEach(function (el) {
      var k = el.getAttribute("data-cms");
      if (map[k] != null) el.innerHTML = sanitize(map[k]);
      if (map[k + "@href"] != null && el.tagName === "A") el.setAttribute("href", safeUrl(map[k + "@href"]));
    });
    document.querySelectorAll("[data-cms-img]").forEach(function (el) {
      var k = el.getAttribute("data-cms-img");
      if (map[k]) el.setAttribute("src", safeUrl(map[k]));
      if (map[k + "@alt"] != null) el.setAttribute("alt", map[k + "@alt"]);
    });
    document.querySelectorAll("[data-cms-bg]").forEach(function (el) {
      var v = map[el.getAttribute("data-cms-bg")];
      if (v) el.style.backgroundImage = "url('" + safeUrl(v).replace(/'/g, "%27") + "')";
    });
    document.querySelectorAll("[data-cms-list]").forEach(function (el) {
      var v = map[el.getAttribute("data-cms-list")];
      if (v == null) return;
      var tpl = el.firstElementChild;
      var tag = tpl ? tpl.tagName.toLowerCase() : (el.tagName === "UL" ? "li" : "span");
      var cls = tpl && tpl.className ? ' class="' + esc(tpl.className) + '"' : "";
      el.innerHTML = String(v).split("\n").filter(function (l) { return l.trim(); })
        .map(function (l) { return "<" + tag + cls + ">" + sanitize(l.trim()) + "</" + tag + ">"; }).join("");
    });
  }

  /* ---------------- products ---------------- */
  function mediaBlock(p) {
    var list = (p.media && p.media.length) ? p.media : (p.image_url ? [{ type: "image", url: p.image_url }] : []);
    list = list.filter(function (m) { return m && m.url; });
    if (!list.length) return "";
    function slide(m, i) {
      if (m.type === "video") {
        return '<div class="pm-slide"><video src="' + attr(m.url) + '" muted loop playsinline controls preload="metadata"' +
          (i === 0 ? " autoplay" : "") + "></video></div>";
      }
      return '<div class="pm-slide"><img src="' + attr(m.url) + '" alt="' + esc(p.title) + (list.length > 1 ? " " + (i + 1) : "") + '"' +
        (i ? ' loading="lazy"' : "") + ' data-zoom></div>';
    }
    if (list.length === 1) return '<div class="product-media pm-single">' + slide(list[0], 0) + "</div>";
    return '<div class="product-media pm-slider" data-i="0"><div class="pm-track">' + list.map(slide).join("") + "</div>" +
      '<button class="pm-nav pm-prev" aria-label="Sebelumnya">&#8249;</button><button class="pm-nav pm-next" aria-label="Berikutnya">&#8250;</button>' +
      '<div class="pm-dots">' + list.map(function (m, i) {
        return '<button class="' + (i ? "" : "active ") + (m.type === "video" ? "is-video" : "") + '" data-go="' + i + '" aria-label="Media ' + (i + 1) + '"></button>';
      }).join("") + "</div></div>";
  }

  /* slider + zoom behaviour (delegated, so it works for re-rendered cards) */
  function goTo(slider, i) {
    var slides = slider.querySelectorAll(".pm-slide"), n = slides.length;
    i = (i + n) % n;
    slider.setAttribute("data-i", i);
    slider.querySelector(".pm-track").style.transform = "translateX(" + (-100 * i) + "%)";
    slider.querySelectorAll(".pm-dots button").forEach(function (d, j) { d.classList.toggle("active", j === i); });
    slides.forEach(function (s, j) {
      var v = s.querySelector("video");
      if (!v) return;
      if (j === i) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } else v.pause();
    });
  }
  document.addEventListener("click", function (e) {
    var t = e.target;
    var nav = t.closest && t.closest(".pm-prev, .pm-next, .pm-dots button");
    if (nav) {
      var s = nav.closest(".pm-slider"), cur = +s.getAttribute("data-i") || 0;
      goTo(s, nav.classList.contains("pm-prev") ? cur - 1 : nav.classList.contains("pm-next") ? cur + 1 : +nav.getAttribute("data-go"));
      return;
    }
    if (t.matches && t.matches(".product-media img[data-zoom]")) openZoom(t.src, t.alt);
  });
  var touchX = null;
  document.addEventListener("touchstart", function (e) {
    touchX = e.target.closest && e.target.closest(".pm-slider") ? e.touches[0].clientX : null;
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (touchX == null) return;
    var s = e.target.closest(".pm-slider"), dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (s && Math.abs(dx) > 40) goTo(s, (+s.getAttribute("data-i") || 0) + (dx < 0 ? 1 : -1));
  }, { passive: true });
  function openZoom(src, alt) {
    var o = document.createElement("div");
    o.className = "pm-zoom";
    o.innerHTML = '<img src="' + attr(src) + '" alt="' + esc(alt) + '"><button aria-label="Tutup">&times;</button>';
    o.addEventListener("click", function () { o.remove(); });
    document.addEventListener("keydown", function k(ev) { if (ev.key === "Escape") { o.remove(); document.removeEventListener("keydown", k); } });
    document.body.appendChild(o);
  }

  function productCard(p) {
    var wide = p.layout === "wide";
    var media = mediaBlock(p);
    var desc = String(p.descriptions || "").split(/\n\s*\n/).filter(function (d) { return d.trim(); })
      .map(function (d) { return '<p class="desc">' + sanitize(d.trim()).replace(/\n/g, "<br>") + "</p>"; }).join("");
    var note = p.note ? '<div class="note-box">' + sanitize(p.note) + "</div>" : "";
    var video = p.video_url
      ? '<div style="margin-top:20px; border-radius:6px; overflow:hidden; aspect-ratio:16/9;"><iframe width="100%" height="100%" src="' +
        attr(youtubeEmbed(p.video_url)) + '" title="' + esc(p.title) + '" frameborder="0" allowfullscreen loading="lazy"></iframe></div>' : "";
    var specs = (p.specs || []).filter(function (s) { return s && (s[0] || s[1]); });
    var table = specs.length ? '<table class="spec-table">' + specs.map(function (s) {
      return "<tr><td>" + esc(s[0]) + "</td><td>" + sanitize(s[1]) + "</td></tr>";
    }).join("") + "</table>" : "";
    var cta = '<a href="#contact" class="card-cta">' + esc(p.cta_label || "Request this product") + " " + ARROW + "</a>";
    var style = wide ? ' style="display:grid; grid-template-columns:' + (media ? "1fr 1.3fr" : "1fr") + ';"' : "";
    return '<div class="product-card"' + style + ">" + media + '<div class="product-body">' +
      (p.kicker ? '<div class="product-kicker">' + sanitize(p.kicker) + "</div>" : "") +
      "<h3>" + esc(p.title) + "</h3>" + desc + note + video + table + cta + "</div></div>";
  }

  function applyProducts(cats, prods) {
    var bar = document.getElementById("tabsBar");
    if (!bar || !cats || !cats.length) return;
    var wrap = bar.parentNode;
    var current = (bar.querySelector(".tab-btn.active") || {}).dataset;
    var activeSlug = current && current.tab;
    if (!cats.some(function (c) { return c.slug === activeSlug; })) activeSlug = cats[0].slug;

    bar.innerHTML = cats.map(function (c) {
      return '<button class="tab-btn' + (c.slug === activeSlug ? " active" : "") + '" data-tab="' + esc(c.slug) + '">' + esc(c.label) + "</button>";
    }).join("");

    var panels = {};
    wrap.querySelectorAll(".tab-panel").forEach(function (p) { panels[p.getAttribute("data-panel")] = p; });
    Object.keys(panels).forEach(function (slug) {
      if (!cats.some(function (c) { return c.slug === slug; })) panels[slug].remove();
    });

    cats.forEach(function (c) {
      var panel = panels[c.slug];
      if (!panel) {
        panel = document.createElement("div");
        panel.className = "tab-panel";
        panel.setAttribute("data-panel", c.slug);
      }
      wrap.appendChild(panel); // keeps panels in category order, after the tab bar
      panel.classList.toggle("active", c.slug === activeSlug);

      var intro = panel.querySelector(".cat-intro");
      if (!intro) { intro = document.createElement("p"); intro.className = "cat-intro"; panel.insertBefore(intro, panel.firstChild); }
      intro.innerHTML = sanitize(c.intro || "");
      intro.style.display = c.intro ? "" : "none";

      panel.querySelectorAll(".product-grid").forEach(function (g) { g.remove(); });
      var list = (prods || []).filter(function (p) { return p.category_slug === c.slug; });
      if (list.length) {
        var grid = document.createElement("div");
        grid.className = "product-grid";
        if (list.every(function (p) { return p.layout === "wide"; })) grid.style.gridTemplateColumns = "1fr";
        grid.innerHTML = list.map(productCard).join("");
        intro.insertAdjacentElement("afterend", grid);
      }
    });
  }

  /* ---------------- logos, projects, gallery ---------------- */
  function applyItems(items) {
    if (!items || !items.length) return;
    function of(list) { return items.filter(function (i) { return i.list === list; }); }
    function logo(i) { return '<img src="' + attr(i.image_url) + '" alt="' + esc(i.title) + '">'; }

    var track = document.getElementById("marqueeTrack");
    if (track) { var m = of("marquee_logo").map(logo).join(""); track.innerHTML = m + m; }

    var spec = document.getElementById("specialityGrid");
    if (spec) spec.innerHTML = of("speciality_logo").map(function (i) { return '<div class="blogo">' + logo(i) + "</div>"; }).join("");

    var retail = document.getElementById("retailGrid");
    if (retail) retail.innerHTML = of("retail_logo").map(function (i) { return '<div class="blogo">' + logo(i) + "</div>"; }).join("");

    var proj = document.getElementById("projectScroller");
    if (proj) proj.innerHTML = of("project").map(function (i) {
      return '<div class="project-card"><div class="pj-media"><img src="' + attr(i.image_url) + '" alt="' + esc(i.title) +
        '" loading="lazy"></div><div class="pj-body"><h4>' + esc(i.title) + "</h4><p>" + esc(i.description) + "</p></div></div>";
    }).join("");

    var gal = document.getElementById("engGallery");
    if (gal) gal.innerHTML = of("gallery").map(function (i) {
      return '<img src="' + attr(i.image_url) + '" alt="' + esc(i.title) + '" loading="lazy">';
    }).join("");
  }

  function applyAll(d) {
    try { applyContent(d.content); } catch (e) { console.warn("[cms] content", e); }
    try { applyProducts(d.categories, d.products); } catch (e) { console.warn("[cms] products", e); }
    try { applyItems(d.items); } catch (e) { console.warn("[cms] items", e); }
  }

  /* ---------------- load ---------------- */
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) {}

  function reveal() { root.classList.remove("cms-loading"); }
  if (cached) {
    // returning visitor: show last known content instantly, refresh in background
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { applyAll(cached); });
    else applyAll(cached);
  } else {
    root.classList.add("cms-loading");
    setTimeout(reveal, 1500); // never keep content hidden for long
  }

  var H = { apikey: C.key }; // publishable key: sent as apikey only
  function get(path) {
    return fetch(C.url + "/rest/v1/" + path, { headers: H }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  }
  Promise.all([
    get("winspeed_content?select=key,value"),
    get("winspeed_categories?select=slug,label,intro&visible=eq.true&order=sort_order,label"),
    get("winspeed_products?select=*&visible=eq.true&order=sort_order,title"),
    get("winspeed_items?select=list,image_url,title,description&visible=eq.true&order=sort_order,title"),
  ]).then(function (r) {
    var data = { content: r[0], categories: r[1], products: r[2], items: r[3] };
    function go() { applyAll(data); reveal(); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) {}
  }).catch(function (e) {
    console.warn("[cms] using built-in content:", e);
    reveal();
  });
})();
