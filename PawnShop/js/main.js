/**
 * main.js — PawnShop | South Park
 */

// ── Helpers ───────────────────────────────────
function escHTML(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}
function safeParse(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
async function hashPassword(pass) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pass));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}
function confirmAction(msg) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "confirm-overlay";
    ov.innerHTML = `<div class="confirm-box"><p>${escHTML(msg)}</p><div class="confirm-actions"><button class="btn btn-outline confirm-no">Annuler</button><button class="btn btn-gold confirm-yes">Confirmer</button></div></div>`;
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add("open"));
    ov.querySelector(".confirm-yes").addEventListener("click", () => { ov.remove(); resolve(true); });
    ov.querySelector(".confirm-no").addEventListener("click", () => { ov.remove(); resolve(false); });
    ov.addEventListener("click", e => { if (e.target === ov) { ov.remove(); resolve(false); } });
  });
}
function logAction(action) {
  const logs = safeParse("ps_audit_log", []);
  const user = localStorage.getItem("ps_user") || "inconnu";
  logs.push({ date: new Date().toLocaleString("fr-FR"), user, action });
  if (logs.length > 500) logs.splice(0, logs.length - 500);
  localStorage.setItem("ps_audit_log", JSON.stringify(logs));
}

// ── État ──────────────────────────────────────
let filtreActif  = "tous";
let recherche    = "";
let currentPage  = 1;
const ITEMS_PER_PAGE = 12;
let triActif = "defaut";
let statutFiltre = "tous";

// ── DOM (éléments communs) ────────────────────
const navbar = document.getElementById("navbar");

// ── Sidebar site public ──
if (document.getElementById("sidebar")) {
  const hamburger   = document.getElementById("hamburger");
  const sidebar     = document.getElementById("sidebar");
  const backdrop    = document.getElementById("sidebarBackdrop");
  const sidebarLinks= document.querySelectorAll(".sidebar-link");
  function openSB()  { if(!sidebar) return; sidebar.classList.add("open"); backdrop.classList.add("open"); hamburger.classList.add("open"); document.body.style.overflow="hidden"; }
  function closeSB() { if(!sidebar) return; sidebar.classList.remove("open"); backdrop.classList.remove("open"); hamburger.classList.remove("open"); document.body.style.overflow=""; }
  if (hamburger) hamburger.addEventListener("click", () => sidebar.classList.contains("open") ? closeSB() : openSB());
  if (backdrop) backdrop.addEventListener("click", closeSB);
  sidebarLinks.forEach(a => a.addEventListener("click", closeSB));
  document.addEventListener("keydown", e => { if (e.key==="Escape") { closeSB(); if(typeof closeModal==="function") closeModal(); if(typeof closeRdv==="function") closeRdv(); } });
}

// ── Sidebar: profil connecté ──
(function(){
  const sbot = document.querySelector(".sidebar-bottom");
  if (!sbot || document.getElementById("dashboard")) return;
  if (sessionStorage.getItem("ps_logged") === "1") {
    const user = sessionStorage.getItem("ps_user") || "Admin";
    const initials = user.split(" ").map(w=>w[0]).join("").toUpperCase().slice(0,2);
    const grades = safeParse("ps_grades", []);
    const userGrades = grades.filter(g => g.user === user);
    const topGrade = userGrades.length ? userGrades[0].grade : (user==="admin" ? "CEO" : "Citoyen");
    const sbProf = safeParse("ps_profil_" + user, {});
    const avatarHTML = sbProf.photo
      ? `<img src="${escHTML(sbProf.photo)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" />`
      : escHTML(initials);
    const sbDisplayName = (sbProf.prenom && sbProf.nom) ? (sbProf.prenom + " " + sbProf.nom) : "";
    sbot.innerHTML = `
      <div class="sb-profile">
        <div class="sb-avatar">${avatarHTML}</div>
        ${sbDisplayName ? `<strong class="sb-username">${escHTML(sbDisplayName.toUpperCase())}</strong>` : ""}
        <div class="sb-profile-actions">
          <a href="dashboard.html" class="sb-btn" style="text-decoration:none;text-align:center;flex:1">Mon espace</a>
          <button class="sb-logout-icon" id="sbLogoutBtn" title="D\u00e9connexion">&#x27A1;</button>
        </div>
      </div>
      <img src="image/logo_pawn_shop-removebg-preview.png" alt="PawnShop" class="sb-logo" />
    `;
    document.getElementById("sbLogoutBtn").addEventListener("click", () => {
      sessionStorage.removeItem("ps_logged");
      sessionStorage.removeItem("ps_user");
      location.reload();
    });
  }
})();

// ── Navbar scroll ─────────────────────────────
if (navbar) window.addEventListener("scroll", () => { navbar.classList.toggle("scrolled", window.scrollY > 20); });

// ── Direction (page contact) ──
(function(){
  const dirGrid = document.getElementById("dirGrid");
  if (!dirGrid) return;
  const noDir = document.getElementById("noDir");
  const dirGrades = ["CEO", "Co CEO", "Managers"];
  const gradeLabels = {"CEO":"CEO","Co CEO":"Co-CEO","Managers":"Manager général"};
  const grades = safeParse("ps_grades", []);
  const accounts = safeParse("ps_accounts", []);

  // Collect users that have direction grades
  const dirMembers = [];
  const seen = {};
  grades.forEach(g => {
    if (dirGrades.includes(g.grade) && !seen[g.user]) {
      seen[g.user] = true;
      const prof = safeParse("ps_profil_" + g.user, {});
      const acc = accounts.find(a => a.username === g.user);
      const prenom = prof.prenom || (acc && acc.prenom) || "";
      const nom = prof.nom || (acc && acc.nom) || "";
      if (!prenom || !nom) return; // N'afficher que si le profil est rempli
      const tel = prof.tel || "Non renseigné";
      const fullName = prenom + " " + nom;
      const initials = (prenom[0] + nom[0]).toUpperCase();
      // Get highest direction grade for this user
      const userDirGrades = grades.filter(gg => gg.user === g.user && dirGrades.includes(gg.grade));
      const bestGrade = userDirGrades.sort((a,b) => dirGrades.indexOf(a.grade) - dirGrades.indexOf(b.grade))[0].grade;
      dirMembers.push({ initials, fullName, grade: gradeLabels[bestGrade] || bestGrade, tel, photo: prof.photo || null });
    }
  });
  // Also check admin — only if profile is filled
  const adminProf = safeParse("ps_profil_admin", {});
  if (!seen["admin"] && adminProf.prenom && adminProf.nom) {
    const pn = adminProf.prenom;
    const nm = adminProf.nom;
    const fullName = pn + " " + nm;
    const initials = (pn[0] + nm[0]).toUpperCase();
    dirMembers.unshift({ initials, fullName, grade: "CEO", tel: adminProf.tel || "Non renseigné", photo: adminProf.photo || null });
  }

  if (!dirMembers.length) { noDir.classList.remove("hidden"); return; }
  noDir.classList.add("hidden");
  dirMembers.forEach((m, i) => {
    const avatarContent = m.photo
      ? `<img src="${escHTML(m.photo)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" />`
      : escHTML(m.initials);
    dirGrid.innerHTML += `<div class="dir-card" style="animation-delay:${i * 0.12}s">
      <div class="dir-avatar">${avatarContent}</div>
      <strong class="dir-role">${escHTML(m.grade)}</strong>
      <span class="dir-name">${escHTML(m.fullName)}</span>
      <em class="dir-team">Membre de l'équipe PawnShop</em>
      <span class="dir-tel">Téléphone : ${escHTML(m.tel)}</span>
    </div>`;
  });
})();

// ── Toast (global) ────────────────────────────
const toast    = document.getElementById("toast");
const toastMsg = document.getElementById("toastMsg");
let toastT;
function showToast(msg){ if(!toast||!toastMsg)return; toastMsg.textContent=msg;toast.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>toast.classList.remove("show"),3200) }

// ── Modal Rendez-vous ─────────────────────────
const rdvBtn     = document.getElementById("rdvBtn");
const rdvOverlay = document.getElementById("rdvOverlay");
const rdvClose   = document.getElementById("rdvClose");
const rdvForm    = document.getElementById("rdvForm");

function openRdv()  { if(rdvOverlay){rdvOverlay.classList.add("open");document.body.style.overflow="hidden"} }
function closeRdv() { if(rdvOverlay){rdvOverlay.classList.remove("open");document.body.style.overflow=""} }

if(rdvBtn) rdvBtn.addEventListener("click", openRdv);
if(rdvClose) rdvClose.addEventListener("click", closeRdv);
if(rdvOverlay) rdvOverlay.addEventListener("click", e => { if(e.target===rdvOverlay) closeRdv(); });
if(rdvForm) rdvForm.addEventListener("submit", e => {
  e.preventDefault();
  const rdvs = safeParse("ps_rdv", []);
  const now = new Date();
  rdvs.push({
    prenom: document.getElementById("rdvPrenom").value.trim(),
    nom: document.getElementById("rdvNom").value.trim(),
    tel: document.getElementById("rdvTel").value.trim(),
    raison: document.getElementById("rdvRaison").value.trim(),
    date: now.toLocaleDateString("fr-FR") + " " + now.toLocaleTimeString("fr-FR")
  });
  localStorage.setItem("ps_rdv", JSON.stringify(rdvs));
  closeRdv();
  if(typeof showToast==="function") showToast("Demande de rendez-vous envoyée !");
  else alert("Demande de rendez-vous envoyée !");
  rdvForm.reset();
});

// ── Formulaire Recrutement ────────────────────
const recrutementForm = document.getElementById("recrutementForm");
if (recrutementForm) {
  recrutementForm.addEventListener("submit", e => {
    e.preventDefault();
    const fields = ["recNomPrenom","recDateNaissance","recTelephone","recDisponibilites","recPresentation","recMotivations"];
    const allFilled = fields.every(id => document.getElementById(id).value.trim());
    if (!allFilled) { showToast("Veuillez remplir tous les champs."); return; }
    const cands = safeParse("ps_candidatures", []);
    const now = new Date();
    const mois = ["JANVIER","FÉVRIER","MARS","AVRIL","MAI","JUIN","JUILLET","AOÛT","SEPTEMBRE","OCTOBRE","NOVEMBRE","DÉCEMBRE"];
    cands.push({
      nom: document.getElementById("recNomPrenom").value.trim(),
      dateNaissance: document.getElementById("recDateNaissance").value,
      telephone: document.getElementById("recTelephone").value.trim(),
      disponibilites: document.getElementById("recDisponibilites").value.trim(),
      presentation: document.getElementById("recPresentation").value.trim(),
      motivations: document.getElementById("recMotivations").value.trim(),
      date: now.getDate() + " " + mois[now.getMonth()] + " " + now.getFullYear(),
      createdAt: now.toLocaleDateString("fr-FR") + " " + now.toLocaleTimeString("fr-FR"),
      treated: false
    });
    localStorage.setItem("ps_candidatures", JSON.stringify(cands));
    showToast("Candidature envoyée avec succès !");
    recrutementForm.reset();
  });
}

// ── Page Avis ─────────────────────────────────
const avisGrid = document.getElementById("avisGrid");
if (avisGrid) {
  // Données initiales
  const defaultAvis = [];

  let avisData = safeParse("ps_avis", null) || defaultAvis;

  function saveAvis() { localStorage.setItem("ps_avis", JSON.stringify(avisData)); }

  function starsHTML(n) { return '<span class="avis-review-stars">' + "★".repeat(n) + "☆".repeat(5 - n) + "</span>"; }

  function renderAvis() {
    // Cards
    avisGrid.innerHTML = "";
    avisData.forEach(a => {
      const card = document.createElement("div");
      card.className = "avis-review";
      card.innerHTML = `<span class="avis-review-author">${escHTML(a.prenom)} ${escHTML(a.nom)}</span><span class="avis-review-date">${escHTML(a.date)}</span><p class="avis-review-text">${escHTML(a.msg)}</p>${starsHTML(a.note)}`;
      avisGrid.appendChild(card);
    });

    // Stats
    const total = avisData.length;
    const avg = total ? (avisData.reduce((s, a) => s + a.note, 0) / total).toFixed(1) : "0";
    document.getElementById("avisCount").textContent = total;
    document.getElementById("avisAvg").textContent = avg;
    document.getElementById("avisTotal").textContent = total;
    document.getElementById("avisStarsGlobal").innerHTML = starsHTML(Math.round(parseFloat(avg)));

    // Bars
    const bars = document.getElementById("avisBars");
    bars.innerHTML = "";
    for (let i = 5; i >= 1; i--) {
      const count = avisData.filter(a => a.note === i).length;
      const pct = total ? Math.round((count / total) * 100) : 0;
      const row = document.createElement("div");
      row.className = "avis-bar-row";
      row.innerHTML = `<span class="avis-star-label">★ ${i}</span><div class="avis-bar-track"><div class="avis-bar-fill" style="width:${pct}%"></div></div><span class="avis-bar-count">${count}</span>`;
      bars.appendChild(row);
    }
  }

  // Modal
  const avisOverlay = document.getElementById("avisOverlay");
  const avisWriteBtn = document.getElementById("avisWriteBtn");
  const avisCancel = document.getElementById("avisCancel");
  const avisForm = document.getElementById("avisForm");
  let pickedNote = 5;

  function openAvisModal() { avisOverlay.classList.add("open"); document.body.style.overflow = "hidden"; }
  function closeAvisModal() { avisOverlay.classList.remove("open"); document.body.style.overflow = ""; }

  avisWriteBtn.addEventListener("click", openAvisModal);
  avisCancel.addEventListener("click", closeAvisModal);
  avisOverlay.addEventListener("click", e => { if (e.target === avisOverlay) closeAvisModal(); });

  // Star picker
  const starEls = document.querySelectorAll("#avisStarPicker .avis-star");
  function updateStars(v) {
    pickedNote = v;
    starEls.forEach(s => s.classList.toggle("active", parseInt(s.dataset.v) <= v));
  }
  starEls.forEach(s => {
    s.addEventListener("click", () => updateStars(parseInt(s.dataset.v)));
    s.addEventListener("mouseenter", () => {
      const v = parseInt(s.dataset.v);
      starEls.forEach(x => x.classList.toggle("active", parseInt(x.dataset.v) <= v));
    });
  });
  document.getElementById("avisStarPicker").addEventListener("mouseleave", () => updateStars(pickedNote));
  updateStars(5);

  // Submit
  avisForm.addEventListener("submit", e => {
    e.preventDefault();
    const prenom = document.getElementById("avisPrenom").value.trim();
    const nom = document.getElementById("avisNom").value.trim();
    const msg = document.getElementById("avisMessage").value.trim();
    if (!prenom || !nom || !msg) { showToast("Veuillez remplir tous les champs."); return; }
    const now = new Date();
    const mois = ["JANVIER","FÉVRIER","MARS","AVRIL","MAI","JUIN","JUILLET","AOÛT","SEPTEMBRE","OCTOBRE","NOVEMBRE","DÉCEMBRE"];
    const dateStr = now.getDate() + " " + mois[now.getMonth()] + " " + now.getFullYear();
    avisData.unshift({ prenom, nom, date: dateStr, note: pickedNote, msg });
    saveAvis();
    closeAvisModal();
    avisForm.reset();
    pickedNote = 5; updateStars(5);
    showToast("Merci pour votre avis !");
    renderAvis();
  });

  renderAvis();
}

// ── Éléments catalogue (seulement si on est sur catalogue.html) ──
const grid        = document.getElementById("catalogueGrid");
const overlay     = document.getElementById("modalOverlay");

if (grid) {
    // Gestion des catégories (admin uniquement)
    const catPanel = document.getElementById("catAdminPanel");
    const catInputDash = document.getElementById("catInputDash");
    const addCatBtnDash = document.getElementById("addCatBtnDash");
    const catListDash = document.getElementById("catListDash");
    // Affiche le panneau seulement si admin connecté
    if (catPanel && sessionStorage.getItem("ps_logged") === "1" && (sessionStorage.getItem("ps_user") === "admin")) {
      catPanel.style.display = "block";
      function getCategories() {
        return safeParse("ps_categories", ["Bijoux", "Montres", "Électronique", "Instruments", "Collection"]);
      }
      function saveCategories(cats) {
        localStorage.setItem("ps_categories", JSON.stringify(cats));
      }
      function renderCatListDash() {
        const cats = getCategories();
        catListDash.innerHTML = cats.map(cat => `<span style='display:inline-flex;align-items:center;margin:2px 8px 2px 0;padding:4px 10px;background:rgba(255,255,255,.03);border-radius:8px;font-size:.92em;'>${escHTML(cat)} <button data-delcat='${escHTML(cat)}' title='Supprimer' style='margin-left:6px;background:none;border:none;color:#f04848;font-size:1.1em;cursor:pointer;'>&times;</button></span>`).join("");
        catListDash.querySelectorAll("[data-delcat]").forEach(btn => {
          btn.addEventListener("click", e => {
            e.preventDefault();
            const toDel = btn.getAttribute("data-delcat");
            let cats = getCategories();
            cats = cats.filter(c => c !== toDel);
            saveCategories(cats);
            renderCatListDash();
            showToast("Catégorie supprimée");
          });
        });
      }
      addCatBtnDash.addEventListener("click", () => {
        const val = catInputDash.value.trim();
        if (!val) return showToast("Nom de catégorie vide");
        let cats = getCategories();
        if (cats.includes(val)) return showToast("Catégorie déjà existante");
        cats.push(val);
        saveCategories(cats);
        catInputDash.value = "";
        renderCatListDash();
        showToast("Catégorie ajoutée");
      });
      renderCatListDash();
    }

    // --- RENDU DYNAMIQUE DES CATÉGORIES PUBLIQUES ---
    const filtersDiv = document.getElementById("filters");
    function renderPublicCategories() {
      const cats = safeParse("ps_categories", ["Bijoux", "Montres", "Électronique", "Instruments", "Collection"]);
      let html = `<button class="filter-btn active" data-filter="tous">Tous</button>`;
      cats.forEach(cat => {
        html += `<button class="filter-btn" data-filter="${cat.toLowerCase()}">${escHTML(cat)}</button>`;
      });
      filtersDiv.innerHTML = html;
      // Réattacher les listeners
      const filterBtns = document.querySelectorAll(".filter-btn");
      filterBtns.forEach(b => b.addEventListener("click", () => {
        filterBtns.forEach(x => x.classList.remove("active")); b.classList.add("active");
        filtreActif = b.dataset.filter; currentPage = 1; renderCatalogue();
      }));
    }
    // Appel initial
    if (filtersDiv) renderPublicCategories();
  const noResult    = document.getElementById("noResult");
  const searchInput = document.getElementById("searchInput");
  const searchClear = document.getElementById("searchClear");
  const filterBtns  = document.querySelectorAll(".filter-btn");
  const modalClose  = document.getElementById("modalClose");
  const statutSelect = document.getElementById("statutSelect");

  // Catalogue — source unifiée (base + custom - supprimés)
  function getClientArticles() {
    const custom = safeParse("ps_custom_articles", []);
    const deleted = safeParse("ps_deleted_articles", []);
    const base = (typeof ARTICLES !== "undefined") ? ARTICLES.filter(a => !deleted.includes(a.id)) : [];
    return [...base, ...custom];
  }

  function renderCatalogue() {
    let articles = getClientArticles().filter(a => {
      // Pour le filtre catégorie, comparer en minuscules et sans accents
      const normalize = s => s ? s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase() : '';
      const matchF = filtreActif==="tous" || normalize(a.categorie)===normalize(filtreActif);
      const matchS = !recherche || a.titre.toLowerCase().includes(recherche) || a.categorie.toLowerCase().includes(recherche) || a.description.toLowerCase().includes(recherche);
      const matchStatut = statutFiltre==="tous" || a.statut===statutFiltre;
      return matchF && matchS && matchStatut;
    });
    // Tri
    if (triActif === "prix-asc") articles.sort((a, b) => a.prix - b.prix);
    else if (triActif === "prix-desc") articles.sort((a, b) => b.prix - a.prix);
    else if (triActif === "nom-az") articles.sort((a, b) => a.titre.localeCompare(b.titre));
    else if (triActif === "nom-za") articles.sort((a, b) => b.titre.localeCompare(a.titre));

    grid.innerHTML = "";
    // Afficher le message 'Aucun article...' seulement si une recherche est active
    if (!articles.length) {
      if (recherche && recherche.length > 0) {
        noResult.classList.remove("hidden");
      } else {
        noResult.classList.add("hidden");
      }
      const pag = document.getElementById("pagination");
      if(pag) pag.innerHTML="";
      return;
    }
    noResult.classList.add("hidden");

    // Pagination
    const totalPages = Math.ceil(articles.length / ITEMS_PER_PAGE);
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    const paged = articles.slice(start, start + ITEMS_PER_PAGE);

    paged.forEach(a => {
      const card = document.createElement("article");
      card.className = "card"; card.setAttribute("role","button"); card.setAttribute("tabindex","0"); card.dataset.id = a.id;
      let tag = "";
      if (a.statut==="vendu") tag='<span class="card-tag vendu">Indisponible</span>';
      const imgHTML = a.image ? `<img class="card-img" src="${escHTML(a.image)}" alt="${escHTML(a.titre)}" />` : `<span class="card-emoji">${escHTML(a.emoji)}</span>`;
      card.innerHTML = `<div class="card-img-wrap">${imgHTML}${tag}</div><div class="card-body"><span class="card-cat">${fmtCat(a.categorie)}</span><h3 class="card-title">${escHTML(a.titre)}</h3><div class="card-footer"><span class="card-price">${fmtPrix(a.prix)}</span><button class="btn btn-gold card-btn" ${a.statut==="vendu"?'disabled style="opacity:.45;cursor:default"':""}>${a.statut==="vendu"?"Indisponible":"Voir"}</button></div></div>`;
      card.addEventListener("click", () => openModal(a.id));
      card.addEventListener("keydown", e => { if (e.key==="Enter"||e.key===" ") openModal(a.id); });
      grid.appendChild(card);
    });

    // Pagination
    let pagEl = document.getElementById("pagination");
    if (!pagEl) { pagEl = document.createElement("div"); pagEl.id = "pagination"; pagEl.className = "pagination"; grid.parentNode.appendChild(pagEl); }
    pagEl.innerHTML = "";
    if (totalPages > 1) {
      for (let p = 1; p <= totalPages; p++) {
        const btn = document.createElement("button");
        btn.className = "pag-btn" + (p === currentPage ? " active" : "");
        btn.textContent = p;
        btn.addEventListener("click", () => { currentPage = p; renderCatalogue(); window.scrollTo(0, grid.offsetTop - 80); });
        pagEl.appendChild(btn);
      }
    }
  }

  function fmtCat(c) { return {bijoux:"Bijoux",montres:"Montres",electronique:"Électronique",instruments:"Instruments",collection:"Collection"}[c]||c; }
  function fmtPrix(p) { return new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(p); }

  // Filtres
  filterBtns.forEach(b => b.addEventListener("click", () => {
    filterBtns.forEach(x => x.classList.remove("active")); b.classList.add("active");
    filtreActif = b.dataset.filter; currentPage = 1; renderCatalogue();
  }));

  // Tri
  const sortSelect = document.getElementById("sortSelect");
  if (sortSelect) sortSelect.addEventListener("change", () => { triActif = sortSelect.value; currentPage = 1; renderCatalogue(); });

  // Recherche
  searchInput.addEventListener("input", () => { recherche=searchInput.value.trim().toLowerCase(); searchClear.classList.toggle("visible",recherche.length>0); currentPage = 1; renderCatalogue(); });
  searchClear.addEventListener("click", () => { searchInput.value=""; recherche=""; searchClear.classList.remove("visible"); renderCatalogue(); searchInput.focus(); });

  // Modal
  function openModal(id) {
    const a = getClientArticles().find(x => x.id===id); if (!a) return;
    const modalImgEl = document.getElementById("modalImg");
    if (a.image) {
      modalImgEl.innerHTML = `<img src="${escHTML(a.image)}" alt="${escHTML(a.titre)}" style="max-width:100%;max-height:200px;border-radius:8px;object-fit:contain" />`;
      modalImgEl.style.fontSize = "";
    } else {
      modalImgEl.textContent = a.emoji;
      modalImgEl.style.fontSize = "5rem";
    }
    document.getElementById("modalCategory").textContent=fmtCat(a.categorie);
    document.getElementById("modalTitle").textContent=a.titre;
    document.getElementById("modalDesc").textContent=a.description;
    document.getElementById("modalEtat").textContent=a.statut==="vendu"?"Indisponible":"Disponible";
    document.getElementById("modalRef").textContent="Réf : "+a.ref;
    document.getElementById("modalPrice").textContent=fmtPrix(a.prix);
    const badge=document.getElementById("modalBadge"); badge.className="modal-badge card-tag";
    if (a.statut==="vendu"){badge.textContent="Indisponible";badge.classList.add("vendu")}
    else{badge.textContent="";badge.className="modal-badge"}
    overlay.classList.add("open"); document.body.style.overflow="hidden"; modalClose.focus();
  }
  function closeModal(){if(overlay){overlay.classList.remove("open");document.body.style.overflow=""}}
  modalClose.addEventListener("click",closeModal);
  overlay.addEventListener("click",e=>{if(e.target===overlay)closeModal()});

  renderCatalogue();
}

// closeModal fallback pour la page accueil
if (!overlay) { function closeModal(){} }

// ── Login Personnel ───────────────────────────
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  // Si déjà connecté, rediriger vers dashboard
  if (sessionStorage.getItem("ps_logged") === "1") {
    location.href = "dashboard.html";
  }

  const authLogin    = document.getElementById("authLogin");
  const authRegister = document.getElementById("authRegister");
  const authReset    = document.getElementById("authReset");

  function showModal(modal) {
    [authLogin, authRegister, authReset].forEach(m => { if(m) m.classList.remove("open"); });
    if (modal) modal.classList.add("open");
  }

  // Navigation entre modales
  document.getElementById("goRegister").addEventListener("click", e => { e.preventDefault(); showModal(authRegister); });
  document.getElementById("goReset").addEventListener("click", e => { e.preventDefault(); showModal(authReset); });
  document.getElementById("goLoginFromReg").addEventListener("click", e => { e.preventDefault(); showModal(authLogin); });
  document.getElementById("goLoginFromReset").addEventListener("click", e => { e.preventDefault(); showModal(authLogin); });
  document.getElementById("closeRegister").addEventListener("click", () => showModal(authLogin));
  document.getElementById("closeReset").addEventListener("click", () => showModal(authLogin));

  // Toggle mot de passe — Login
  const passToggle = document.getElementById("passToggle");
  const passInput  = document.getElementById("loginPass");
  passToggle.addEventListener("click", () => {
    const show = passInput.type === "password";
    passInput.type = show ? "text" : "password";
    passToggle.textContent = show ? "Masquer" : "Voir";
  });

  // Toggle mot de passe — Inscription
  const passToggleReg = document.getElementById("passToggleReg");
  const regPassInput  = document.getElementById("regPass");
  if (passToggleReg && regPassInput) {
    passToggleReg.addEventListener("click", () => {
      const show = regPassInput.type === "password";
      regPassInput.type = show ? "text" : "password";
      passToggleReg.textContent = show ? "Masquer" : "Voir";
    });
  }

  // Soumission Login
  loginForm.addEventListener("submit", async e => {
    e.preventDefault();
    const user = document.getElementById("loginUser").value.trim();
    const pass = document.getElementById("loginPass").value;
    const hashed = await hashPassword(pass);
    // Check admin account
    if (user === "admin" && hashed === await hashPassword("admin")) {
      sessionStorage.setItem("ps_logged", "1");
      sessionStorage.setItem("ps_user", user);
      showToast("Connexion réussie !");
      setTimeout(() => location.href = "dashboard.html", 600);
      return;
    }
    // Check registered accounts
    const accounts = safeParse("ps_accounts", []);
    const found = accounts.find(a => a.username === user && a.password === hashed);
    if (found) {
      sessionStorage.setItem("ps_logged", "1");
      sessionStorage.setItem("ps_user", user);
      showToast("Connexion réussie !");
      setTimeout(() => location.href = "dashboard.html", 600);
    } else {
      showToast("Identifiant ou mot de passe incorrect.");
    }
  });

  // Soumission Inscription
  const registerForm = document.getElementById("registerForm");
  if (registerForm) {
    registerForm.addEventListener("submit", async e => {
      e.preventDefault();
      const prenom = document.getElementById("regPrenom").value.trim();
      const nom    = document.getElementById("regNom").value.trim();
      const uname  = document.getElementById("regUsername").value.trim();
      const idPerso= document.getElementById("regId").value.trim();
      const pass   = document.getElementById("regPass").value;
      const accept = document.getElementById("regAccept").checked;
      if (!prenom || !nom || !uname || !idPerso || !pass) { showToast("Veuillez remplir tous les champs."); return; }
      if (!accept) { showToast("Veuillez accepter les clauses de confidentialité."); return; }
      const hashed = await hashPassword(pass);
      const accounts = safeParse("ps_accounts", []);
      accounts.push({ prenom, nom, username: uname, idPerso, password: hashed });
      localStorage.setItem("ps_accounts", JSON.stringify(accounts));
      // Auto-assign grade "Clients"
      const grds = safeParse("ps_grades", []);
      grds.push({ user: uname, grade: "Clients", date: new Date().toLocaleDateString("fr-FR") });
      localStorage.setItem("ps_grades", JSON.stringify(grds));
      showToast("Inscription envoyée avec succès !");
      registerForm.reset();
      setTimeout(() => showModal(authLogin), 800);
    });
  }

  // Soumission Réinitialisation
  const resetForm = document.getElementById("resetForm");
  if (resetForm) {
    resetForm.addEventListener("submit", e => {
      e.preventDefault();
      const user = document.getElementById("resetUser").value.trim();
      const precision = document.getElementById("resetPrecision").value.trim();
      if (!user || !precision) { showToast("Veuillez remplir tous les champs."); return; }
      const resets = safeParse("ps_resets", []);
      resets.push({ username: user, precision, date: new Date().toLocaleDateString("fr-FR") });
      localStorage.setItem("ps_resets", JSON.stringify(resets));
      showToast("Demande de réinitialisation envoyée !");
      resetForm.reset();
      setTimeout(() => showModal(authLogin), 800);
    });
  }
}

// ── Politique de confidentialité (accordion) ──
document.querySelectorAll(".priv-header").forEach(btn => {
  btn.addEventListener("click", () => {
    btn.closest(".priv-section").classList.toggle("open");
  });
});

// ── Upload image article ──
(function(){
  const zone = document.getElementById("catUploadZone");
  if(!zone) return;
  const input = document.getElementById("catImage");
  const preview = document.getElementById("catImagePreview");
  const placeholder = document.getElementById("catUploadPlaceholder");
  const removeBtn = document.getElementById("catImageRemove");
  window._catImageBase64 = null;

  function handleFile(file){
    if(!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = function(e){
      window._catImageBase64 = e.target.result;
      preview.src = e.target.result;
      preview.style.display = "block";
      placeholder.style.display = "none";
      removeBtn.style.display = "flex";
    };
    reader.readAsDataURL(file);
  }

  zone.addEventListener("click", function(e){
    if(e.target === removeBtn || removeBtn.contains(e.target)) return;
    input.click();
  });
  input.addEventListener("change", function(){ if(input.files[0]) handleFile(input.files[0]); });

  zone.addEventListener("dragover", function(e){ e.preventDefault(); zone.classList.add("drag-over"); });
  zone.addEventListener("dragleave", function(){ zone.classList.remove("drag-over"); });
  zone.addEventListener("drop", function(e){
    e.preventDefault(); zone.classList.remove("drag-over");
    if(e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });

  removeBtn.addEventListener("click", function(e){
    e.stopPropagation();
    window._catImageBase64 = null;
    preview.style.display = "none"; preview.src = "";
    placeholder.style.display = "";
    removeBtn.style.display = "none";
    input.value = "";
  });
})();

// ── Dashboard ─────────────────────────────────
const dashMain = document.getElementById("dashboard");
if (dashMain) {
  // Gestion des catégories (admin) pour admin-catalogue
  const catPanel = document.getElementById("catAdminPanel");
  const catInputDash = document.getElementById("catInputDash");
  const addCatBtnDash = document.getElementById("addCatBtnDash");
  const catListDash = document.getElementById("catListDash");
  const catSelect = document.getElementById("catCategorie");
  function getCategories() {
    return safeParse("ps_categories", ["Bijoux", "Montres", "Électronique", "Instruments", "Collection"]);
  }
  function saveCategories(cats) {
    localStorage.setItem("ps_categories", JSON.stringify(cats));
  }
  function renderCatListDash() {
    const cats = getCategories();
    catListDash.innerHTML = cats.map(cat => `<span style='display:inline-flex;align-items:center;margin:2px 8px 2px 0;padding:4px 10px;background:rgba(255,255,255,.03);border-radius:8px;font-size:.92em;'>${escHTML(cat)} <button data-delcat='${escHTML(cat)}' title='Supprimer' style='margin-left:6px;background:none;border:none;color:#f04848;font-size:1.1em;cursor:pointer;'>&times;</button></span>`).join("");
    catListDash.querySelectorAll("[data-delcat]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.preventDefault();
        const toDel = btn.getAttribute("data-delcat");
        let cats = getCategories();
        cats = cats.filter(c => c !== toDel);
        saveCategories(cats);
        renderCatListDash();
        renderCatSelect();
        showToast("Catégorie supprimée");
      });
    });
  }
  function renderCatSelect() {
    if (!catSelect) return;
    const cats = getCategories();
    catSelect.innerHTML = cats.map(cat => `<option value="${escHTML(cat)}">${escHTML(cat)}</option>`).join("");
  }
  if (addCatBtnDash) {
    addCatBtnDash.addEventListener("click", () => {
      const val = catInputDash.value.trim();
      if (!val) return showToast("Nom de catégorie vide");
      let cats = getCategories();
      if (cats.includes(val)) return showToast("Catégorie déjà existante");
      cats.push(val);
      saveCategories(cats);
      catInputDash.value = "";
      renderCatListDash();
      renderCatSelect();
      showToast("Catégorie ajoutée");
    });
    renderCatListDash();
    renderCatSelect();
  }
  // Gestion des catégories (admin)
  // (déjà déclarées plus haut)
  function getCategories() {
    return safeParse("ps_categories", ["Bijoux", "Montres", "Électronique", "Instruments", "Collection"]);
  }
  function saveCategories(cats) {
    localStorage.setItem("ps_categories", JSON.stringify(cats));
  }
  function renderCatListDash() {
    const cats = getCategories();
    catListDash.innerHTML = cats.map(cat => `<span style='display:inline-flex;align-items:center;margin:2px 8px 2px 0;padding:4px 10px;background:rgba(255,255,255,.03);border-radius:8px;font-size:.92em;'>${escHTML(cat)} <button data-delcat='${escHTML(cat)}' title='Supprimer' style='margin-left:6px;background:none;border:none;color:#f04848;font-size:1.1em;cursor:pointer;'>&times;</button></span>`).join("");
    catListDash.querySelectorAll("[data-delcat]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.preventDefault();
        const toDel = btn.getAttribute("data-delcat");
        let cats = getCategories();
        cats = cats.filter(c => c !== toDel);
        saveCategories(cats);
        renderCatListDash();
        showToast("Catégorie supprimée");
      });
    });
  }
  if (addCatBtnDash) {
    addCatBtnDash.addEventListener("click", () => {
      const val = catInputDash.value.trim();
      if (!val) return showToast("Nom de catégorie vide");
      let cats = getCategories();
      if (cats.includes(val)) return showToast("Catégorie déjà existante");
      cats.push(val);
      saveCategories(cats);
      catInputDash.value = "";
      renderCatListDash();
      showToast("Catégorie ajoutée");
    });
    renderCatListDash();
  }
  // Protection
  if (sessionStorage.getItem("ps_logged") !== "1") { location.href = "personnel.html"; }

  const user = sessionStorage.getItem("ps_user") || "Admin";

  // ── Sidebar navigation
  const dsbToggle   = document.getElementById("dsbToggle");
  const dsbBackdrop = document.getElementById("dsbBackdrop");
  const dashSidebar = document.getElementById("dashSidebar");
  const dsbLinks    = document.querySelectorAll(".dsb-link");

  if (dsbToggle) {
    dsbToggle.addEventListener("click", () => { dashSidebar.classList.toggle("open"); dsbBackdrop.classList.toggle("open"); });
    dsbBackdrop.addEventListener("click", () => { dashSidebar.classList.remove("open"); dsbBackdrop.classList.remove("open"); });
  }

  function showPage(pageId) {
    document.querySelectorAll(".dp").forEach(p => p.classList.remove("active"));
    const page = document.getElementById("page-" + pageId);
    if (page) page.classList.add("active");
    dsbLinks.forEach(l => l.classList.toggle("active", l.dataset.page === pageId));
    // Auto-open parent group if child is active
    document.querySelectorAll(".dsb-group").forEach(g => {
      const hasActive = g.querySelector('.dsb-link.active');
      if (hasActive) g.classList.add("open");
    });
    dashSidebar.classList.remove("open");
    dsbBackdrop.classList.remove("open");
    // Hide sidebar on pages with back button, show on main pages
    const hasBack = page && page.querySelector(".dp-back");
    dashSidebar.classList.toggle("dsb-hidden", !!hasBack);
    document.querySelector(".dash-main").classList.toggle("dash-full", !!hasBack);
    window.scrollTo(0, 0);
  }

  dsbLinks.forEach(l => l.addEventListener("click", e => { e.preventDefault(); showPage(l.dataset.page); }));

  // Toggle groups on parent click arrow
  document.querySelectorAll(".dsb-parent").forEach(p => {
    const group = p.closest(".dsb-group");
    const arrow = p.querySelector(".dsb-arrow");
    if (arrow) {
      arrow.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        group.classList.toggle("open");
      });
    }
  });

  // Back buttons
  document.querySelectorAll(".dp-back").forEach(b => b.addEventListener("click", e => { e.preventDefault(); showPage(b.dataset.back); }));

  // Déconnexion
  function doLogout() {
    sessionStorage.removeItem("ps_logged");
    sessionStorage.removeItem("ps_user");
    showToast("Déconnexion effectuée.");
    setTimeout(() => location.href = "personnel.html", 500);
  }
  document.getElementById("dashLogoutBtn").addEventListener("click", doLogout);

  // ═══ TABLEAU DE BORD ═══
  const tdbUserName = document.getElementById("tdbUserName");
  const tdbAvatar   = document.getElementById("tdbAvatar");
  if (tdbUserName) {
    const accs = safeParse("ps_accounts", []);
    const prof = safeParse("ps_profil_" + user, {});
    const acc = accs.find(a => a.username === user);
    const prenom = prof.prenom || (acc && acc.prenom) || "";
    const nom = prof.nom || (acc && acc.nom) || "";
    tdbUserName.textContent = (prenom && nom) ? prenom + " " + nom : user;
  }
  if (tdbAvatar) {
    const accs2 = safeParse("ps_accounts", []);
    const prof2 = safeParse("ps_profil_" + user, {});
    const acc2 = accs2.find(a => a.username === user);
    const p = prof2.prenom || (acc2 && acc2.prenom) || "";
    const n = prof2.nom || (acc2 && acc2.nom) || "";
    if (prof2.photo) {
      tdbAvatar.innerHTML = `<img src="${escHTML(prof2.photo)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" />`;
    } else {
      tdbAvatar.textContent = (p && n) ? (p[0] + n[0]).toUpperCase() : user.charAt(0).toUpperCase();
    }
  }

  // Transactions (from ventes)

  function renderTdbStats() {
    const ventesAll = safeParse("ps_ventes", []);
    const vol = ventesAll.reduce((s, v) => s + v.montant, 0);
    const gains = ventesAll.reduce((s, v) => s + (v.commission || 0), 0);
    document.getElementById("tdbTransactions").textContent = ventesAll.length;
    document.getElementById("tdbVolume").textContent = vol + " $";
    document.getElementById("tdbGains").textContent = gains + " $";
  }

  function renderTdbTransactions() {
    const body = document.getElementById("tdbTransBody");
    const noTr = document.getElementById("noTrans");
    if (!body) return;
    const ventesAll = safeParse("ps_ventes", []);
    body.innerHTML = "";
    if (!ventesAll.length) { noTr.classList.remove("hidden"); return; }
    noTr.classList.add("hidden");
    ventesAll.slice(-10).reverse().forEach(t => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escHTML(t.date)}</td><td>🔗 ${escHTML(t.objet || t.nb + " art.")}</td><td style="color:var(--white);font-weight:700">${escHTML(String(t.montant))} $</td><td style="color:#4caf7a;font-weight:700">+ ${escHTML(String(t.commission || 0))} $</td>`;
      body.appendChild(tr);
    });
  }

  // Chart (simple canvas bars)
  function renderChart() {
    const canvas = document.getElementById("perfChart");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    const W = rect.width, H = rect.height;

    const now = new Date();
    const dayNames = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
    function getMonday(d) {
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      return new Date(d.getFullYear(), d.getMonth(), diff);
    }
    function parseDateFR(str) {
      const p = (str || "").split("/");
      if (p.length < 3) return null;
      return new Date(parseInt(p[2],10), parseInt(p[1],10)-1, parseInt(p[0],10));
    }
    function sameDay(a, b) { return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate(); }

    const monday = getMonday(new Date(now));
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      days.push({ date: d, label: dayNames[i] });
    }

    // Aggregate stock sorties by day
    const stockData = safeParse("ps_stock", []);
    const sortiesByDay = days.map(day => {
      return stockData
        .filter(m => m.type === "sortie")
        .filter(m => { const d = parseDateFR(m.date); return d && sameDay(d, day.date); })
        .reduce((s, m) => s + (m.qte || 0), 0);
    });

    // Aggregate ventes by day
    const ventesData = safeParse("ps_ventes", []);
    const ventesByDay = days.map(day => {
      return ventesData
        .filter(v => { const d = parseDateFR(v.date); return d && sameDay(d, day.date); })
        .reduce((s, v) => s + (v.montant || 0), 0);
    });

    const sorties = sortiesByDay;
    const ventesChart = ventesByDay;
    const maxVal = Math.max(...sorties, ...ventesChart, 1) * 1.15;
    const barW = 22, gap = 6;
    const groupW = barW * 2 + gap;
    const totalW = days.length * groupW + (days.length - 1) * 24;
    const startX = (W - totalW) / 2;
    const chartBottom = H - 30;
    const chartTop = 20;
    const chartH = chartBottom - chartTop;

    // Y axis lines
    ctx.strokeStyle = "rgba(255,255,255,.06)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = chartTop + (chartH / 4) * i;
      ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(W - 10, y); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.3)";
      ctx.font = "11px Inter";
      ctx.textAlign = "right";
      ctx.fillText(Math.round(maxVal - (maxVal / 4) * i), 36, y + 4);
    }

    days.forEach((day, i) => {
      const x = startX + i * (groupW + 24);
      // Sorties (red)
      const h1 = (sorties[i] / maxVal) * chartH;
      ctx.fillStyle = "#e05050";
      ctx.beginPath();
      ctx.roundRect(x, chartBottom - h1, barW, h1, [4, 4, 0, 0]);
      ctx.fill();
      // Ventes (green)
      const h2 = (ventesChart[i] / maxVal) * chartH;
      ctx.fillStyle = "#4caf7a";
      ctx.beginPath();
      ctx.roundRect(x + barW + gap, chartBottom - h2, barW, h2, [4, 4, 0, 0]);
      ctx.fill();
      // Label
      ctx.fillStyle = sameDay(day.date, now) ? "rgba(201,168,76,.9)" : "rgba(255,255,255,.5)";
      ctx.font = "11px Inter";
      ctx.textAlign = "center";
      ctx.fillText(day.label, x + groupW / 2, H - 8);
    });
  }
  // Commission par grade (déclaré ici pour être dispo partout)
  const GRADE_LIST = ["CEO","Co CEO","Managers","Employé.e","Clients"];
  const PERM_LIST  = ["Accès admin (général)","Gestion des comptes","Gestion des paies","Gestion des grades","Gestion des ventes","Gestion des rendez-vous","Gestion du recrutement","Gestion des licenciements","Gestion des avis","Gestion du catalogue","Gestion du stock"];
  const DEFAULT_COMMISSIONS = { "CEO": 20, "Co CEO": 20, "Managers": 15, "Employé.e": 10, "Clients": 0 };
  let gradeCommissions = safeParse("ps_grade_commissions", null);
  if (!gradeCommissions) { gradeCommissions = JSON.parse(JSON.stringify(DEFAULT_COMMISSIONS)); localStorage.setItem("ps_grade_commissions", JSON.stringify(gradeCommissions)); }

  function getCommissionRate(username) {
    const userGrades = safeParse("ps_grades", []).filter(g => g.user === username);
    if (!userGrades.length) {
      // Admin gets CEO commission by default
      if (username.toLowerCase() === "admin") return gradeCommissions["CEO"] || 0;
      return gradeCommissions["Employé.e"] || 0;
    }
    let maxComm = 0;
    userGrades.forEach(g => { const c = gradeCommissions[g.grade]; if (c !== undefined && c > maxComm) maxComm = c; });
    return maxComm;
  }

  // Update grade & commission badges
  const tdbBadgeRole = document.getElementById("tdbBadgeRole");
  const tdbCommRate = document.getElementById("tdbCommRate");
  if (tdbBadgeRole) {
    const userGrades = safeParse("ps_grades", []).filter(g => g.user === user);
    if (userGrades.length) {
      tdbBadgeRole.textContent = "🔒 " + userGrades.map(g => g.grade).join(", ");
    } else if (user.toLowerCase() === "admin") {
      tdbBadgeRole.textContent = "🔒 CEO";
    } else {
      tdbBadgeRole.textContent = "🔒 Aucun grade";
    }
  }
  if (tdbCommRate) {
    tdbCommRate.textContent = getCommissionRate(user) + "%";
  }

  // ═══ PERMISSIONS SIDEBAR ═══
  // Get all permissions for the current user based on their grades
  function getUserPermissions(username) {
    const userGrades = safeParse("ps_grades", []).filter(g => g.user === username);
    const perms = safeParse("ps_grade_permissions", null);
    if (!perms) return [];
    // Admin gets all permissions by default
    if (username.toLowerCase() === "admin") return PERM_LIST.slice();
    const allPerms = new Set();
    userGrades.forEach(g => {
      (perms[g.grade] || []).forEach(p => allPerms.add(p));
    });
    return [...allPerms];
  }

  const userPerms = getUserPermissions(user);

  // Hide sidebar items the user doesn't have permission for
  document.querySelectorAll("[data-perm]").forEach(el => {
    const perm = el.getAttribute("data-perm");
    if (perm === "admin") {
      if (user.toLowerCase() !== "admin") el.style.display = "none";
    } else if (!userPerms.includes(perm)) {
      el.style.display = "none";
    }
  });

  // Hide category headers if all items in their nav are hidden
  document.querySelectorAll("[data-perm-cat]").forEach(cat => {
    const key = cat.getAttribute("data-perm-cat");
    const nav = document.querySelector(`[data-perm-nav="${key}"]`);
    if (nav) {
      const visibleItems = [...nav.children].filter(c => c.style.display !== "none");
      if (!visibleItems.length) {
        cat.style.display = "none";
        nav.style.display = "none";
      }
    }
  });

  renderTdbStats();
  renderTdbTransactions();
  setTimeout(renderChart, 100);
  window.addEventListener("resize", renderChart);

  // ═══ MON PROFIL ═══
  const profilData = safeParse("ps_profil_" + user, {});
  const profNom      = document.getElementById("profNom");
  const profPrenom   = document.getElementById("profPrenom");
  const profUsername  = document.getElementById("profUsername");
  const statUsername  = document.getElementById("statUsername");
  const statSince    = document.getElementById("statSince");

  if (profNom) profNom.value = profilData.nom || "";
  if (profPrenom) profPrenom.value = profilData.prenom || "";
  if (profUsername) profUsername.value = user;
  if (statUsername) statUsername.textContent = user;
  if (statSince) statSince.textContent = profilData.since || new Date().toLocaleDateString("fr-FR");

  // Render user grades in profile
  const profilGradesEl = document.getElementById("profilGrades");
  if (profilGradesEl) {
    const ug = safeParse("ps_grades", []).filter(g => g.user === user);
    if (ug.length) {
      profilGradesEl.innerHTML = ug.map(g => `<span class="profil-grade">${escHTML(g.grade)}</span>`).join("");
    } else {
      profilGradesEl.innerHTML = `<span class="profil-grade">Aucun grade</span>`;
    }
  }

  const profilAvatar = document.getElementById("profilAvatar");
  const profilAvatarText = document.getElementById("profilAvatarText");
  const profilAvatarImg = document.getElementById("profilAvatarImg");
  const profilAvatarInput = document.getElementById("profilAvatarInput");

  // Load existing photo or initials
  if (profilAvatar) {
    if (profilData.photo) {
      profilAvatarImg.src = profilData.photo;
      profilAvatarImg.style.display = "block";
      profilAvatarText.style.display = "none";
    } else if (profilData.nom && profilData.prenom) {
      profilAvatarText.textContent = (profilData.prenom[0] + profilData.nom[0]).toUpperCase();
    }
    // Click to upload
    profilAvatar.addEventListener("click", () => profilAvatarInput.click());
    profilAvatarInput.addEventListener("change", () => {
      const file = profilAvatarInput.files[0];
      if (!file || !file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        profilAvatarImg.src = e.target.result;
        profilAvatarImg.style.display = "block";
        profilAvatarText.style.display = "none";
        // Save immediately
        const cur = safeParse("ps_profil_" + user, {});
        cur.photo = e.target.result;
        localStorage.setItem("ps_profil_" + user, JSON.stringify(cur));
        showToast("Photo de profil mise à jour !");
      };
      reader.readAsDataURL(file);
    });
  }

  // Profil form save
  const saveProfile = document.getElementById("saveProfile");
  if (saveProfile) {
    saveProfile.addEventListener("click", () => {
      const cur = safeParse("ps_profil_" + user, {});
      const data = {
        nom: profNom.value.trim(),
        prenom: profPrenom.value.trim(),
        tel: document.getElementById("profTel").value.trim(),
        dob: document.getElementById("profDob").value,
        iban: document.getElementById("profIban").value.trim(),
        since: profilData.since || new Date().toLocaleDateString("fr-FR"),
        photo: cur.photo || null
      };
      localStorage.setItem("ps_profil_" + user, JSON.stringify(data));
      showToast("Profil enregistré !");
      if (data.prenom && data.nom) {
        profilAvatarText.textContent = (data.prenom[0] + data.nom[0]).toUpperCase();
      }
    });
  }

  // IBAN copy
  const ibanCopy = document.getElementById("ibanCopy");
  if (ibanCopy) ibanCopy.addEventListener("click", () => {
    const val = document.getElementById("profIban").value;
    navigator.clipboard.writeText(val).then(() => showToast("IBAN copié !"));
  });

  // Document uploads
  function setupDocUpload(inputId, zoneId, previewId) {
    const input = document.getElementById(inputId);
    const zone = document.getElementById(zoneId);
    const preview = document.getElementById(previewId);
    if (!input) return;
    input.addEventListener("change", () => {
      const file = input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = e => {
        zone.innerHTML = `<img src="${e.target.result}" alt="Document" />`;
        if (preview) preview.innerHTML = `<img src="${e.target.result}" alt="Aperçu" />`;
      };
      reader.readAsDataURL(file);
    });
  }
  setupDocUpload("fileCni", "docCni", "previewCni");
  setupDocUpload("filePermis", "docPermis", null);

  // ═══ SÉCURITÉ — CHANGEMENT MDP ═══
  const securityForm = document.getElementById("securityForm");
  const secResetBtn = document.getElementById("secResetBtn");

  if (securityForm) securityForm.addEventListener("submit", async e => {
    e.preventDefault();
    const oldPwd = document.getElementById("secOld").value;
    const newPwd = document.getElementById("secNew").value;
    const confirmPwd = document.getElementById("secConfirm").value;
    if (!oldPwd || !newPwd || !confirmPwd) { showToast("Remplissez tous les champs."); return; }
    if (newPwd !== confirmPwd) { showToast("Les mots de passe ne correspondent pas."); return; }
    if (newPwd.length < 8) { showToast("Le mot de passe doit contenir au moins 8 caractères."); return; }
    const hashedOld = await hashPassword(oldPwd);
    const accounts = safeParse("ps_accounts", []);
    if (user === "admin") {
      const storedAdminPwd = localStorage.getItem("ps_admin_pwd") || await hashPassword("admin");
      if (hashedOld !== storedAdminPwd) { showToast("Ancien mot de passe incorrect."); return; }
      localStorage.setItem("ps_admin_pwd", await hashPassword(newPwd));
    } else {
      const acc = accounts.find(a => a.username === user);
      if (!acc || acc.password !== hashedOld) { showToast("Ancien mot de passe incorrect."); return; }
      acc.password = await hashPassword(newPwd);
      localStorage.setItem("ps_accounts", JSON.stringify(accounts));
    }
    showToast("Mot de passe mis à jour !");
    securityForm.reset();
  });

  if (secResetBtn) secResetBtn.addEventListener("click", () => {
    document.getElementById("secOld").value = "";
    document.getElementById("secNew").value = "";
    document.getElementById("secConfirm").value = "";
  });

  // ═══ MES PAYES ═══
  const payesData = safeParse("ps_payes_" + user, []);
  const payesFilters = document.querySelectorAll(".payes-fbtn");

  function renderPayes(filter) {
    const body = document.getElementById("payesBody");
    const noP = document.getElementById("noPayes");
    const totalEl = document.getElementById("payesTotal");
    if (!body) return;
    body.innerHTML = "";
    const filtered = filter === "all" ? payesData : payesData.filter(p => p.semaine === filter);
    const total = filtered.reduce((s, p) => s + p.montant, 0);
    totalEl.textContent = "$" + total;
    if (!filtered.length) { noP.style.display = "block"; return; }
    noP.style.display = "none";
    filtered.forEach(p => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escHTML(p.date)}</td><td>${escHTML(p.payeur)}</td><td style="font-weight:700">${escHTML(String(p.montant))} $</td>`;
      body.appendChild(tr);
    });
  }
  payesFilters.forEach(b => b.addEventListener("click", () => {
    payesFilters.forEach(x => x.classList.remove("active"));
    b.classList.add("active");
    renderPayes(b.dataset.pw);
  }));
  renderPayes("all");

  // ═══ DEMANDE DE CONTRAT ═══
  const contratForm = document.getElementById("contratForm");
  const contrats = safeParse("ps_contrats", []);

  if (contratForm) contratForm.addEventListener("submit", e => {
    e.preventDefault();
    const nom = document.getElementById("ctNom").value.trim();
    const prenom = document.getElementById("ctPrenom").value.trim();
    const pseudo = document.getElementById("ctPseudo").value.trim();
    const poste = document.getElementById("ctPoste").value;
    const date = document.getElementById("ctDate").value;
    if (!nom || !prenom || !pseudo || !poste || !date) { showToast("Veuillez remplir tous les champs."); return; }
    contrats.push({ nom, prenom, pseudo, poste, date, statut: "en-cours", dateDemande: new Date().toLocaleString("fr-FR") });
    localStorage.setItem("ps_contrats", JSON.stringify(contrats));
    showToast("Demande de contrat envoyée !");
    contratForm.reset();
    renderContrats();
  });

  function renderContrats() {
    const ec = document.getElementById("contratsEnCours");
    const ter = document.getElementById("contratsTermines");
    const noEC = document.getElementById("noContratsEC");
    const noTer = document.getElementById("noContratsTer");
    if (!ec) return;
    ec.innerHTML = ""; ter.innerHTML = "";
    const enCours = contrats.filter(c => c.statut === "en-cours");
    const termines = contrats.filter(c => c.statut === "termine");
    if (!enCours.length) { noEC.style.display = "block"; } else { noEC.style.display = "none"; enCours.forEach(c => { ec.innerHTML += `<div class="rh-status-item"><strong>${escHTML(c.prenom)} ${escHTML(c.nom)}</strong> — ${escHTML(c.poste)}<br><small>${escHTML(c.dateDemande)}</small></div>`; }); }
    if (!termines.length) { noTer.style.display = "block"; } else { noTer.style.display = "none"; termines.forEach(c => { ter.innerHTML += `<div class="rh-status-item"><strong>${escHTML(c.prenom)} ${escHTML(c.nom)}</strong> — ${escHTML(c.poste)} ✅</div>`; }); }
  }
  renderContrats();

  // ═══ DEMANDE DE LICENCIEMENT ═══
  const licForm = document.getElementById("licenciementForm");
  const licenciements = safeParse("ps_licenciements", []);

  if (licForm) licForm.addEventListener("submit", e => {
    e.preventDefault();
    const nom = document.getElementById("licNom").value.trim();
    const prenom = document.getElementById("licPrenom").value.trim();
    const poste = document.getElementById("licPoste").value;
    const dateArr = document.getElementById("licDateArr").value;
    const raison = document.getElementById("licRaison").value.trim();
    if (!nom || !prenom || !poste || !dateArr || !raison) { showToast("Veuillez remplir tous les champs."); return; }
    licenciements.push({ nom, prenom, poste, dateArr, raison, statut: "en-cours", dateDemande: new Date().toLocaleString("fr-FR") });
    localStorage.setItem("ps_licenciements", JSON.stringify(licenciements));
    showToast("Demande de licenciement envoyée !");
    licForm.reset();
    renderLicenciements();
  });

  function renderLicenciements() {
    const ec = document.getElementById("licEnCours");
    const ter = document.getElementById("licTermines");
    const noEC = document.getElementById("noLicEC");
    const noTer = document.getElementById("noLicTer");
    if (!ec) return;
    ec.innerHTML = ""; ter.innerHTML = "";
    const enCours = licenciements.filter(l => l.statut === "en-cours");
    const termines = licenciements.filter(l => l.statut === "termine");
    if (!enCours.length) { noEC.style.display = "block"; } else { noEC.style.display = "none"; enCours.forEach(l => { ec.innerHTML += `<div class="rh-status-item"><strong>${escHTML(l.prenom)} ${escHTML(l.nom)}</strong> — ${escHTML(l.poste)}<br><small>${escHTML(l.dateDemande)}</small><br><small>Raison : ${escHTML(l.raison)}</small></div>`; }); }
    if (!termines.length) { noTer.style.display = "block"; } else { noTer.style.display = "none"; termines.forEach(l => { ter.innerHTML += `<div class="rh-status-item"><strong>${escHTML(l.prenom)} ${escHTML(l.nom)}</strong> — ${escHTML(l.poste)} ✅</div>`; }); }
  }
  renderLicenciements();

  // ═══ GRADE ═══

  const gradeForm = document.getElementById("gradeForm");
  const grades = safeParse("ps_grades", []);
  let gradePermissions = safeParse("ps_grade_permissions", null);

  // Default permissions per grade
  const DEFAULT_PERMS = {
    "CEO":        PERM_LIST.slice(),
    "Co CEO":     PERM_LIST.slice(),
    "Managers":   ["Accès admin (général)","Gestion des comptes","Gestion des paies","Gestion des ventes","Gestion des rendez-vous","Gestion du recrutement","Gestion des licenciements","Gestion des avis","Gestion du catalogue","Gestion du stock"],
    "Employé.e":  ["Gestion des ventes"],
    "Clients":    []
  };
  if (!gradePermissions) { gradePermissions = JSON.parse(JSON.stringify(DEFAULT_PERMS)); localStorage.setItem("ps_grade_permissions", JSON.stringify(gradePermissions)); }

  // Render grade checkboxes
  const gradeChecksEl = document.getElementById("gradeChecks");
  if (gradeChecksEl) {
    gradeChecksEl.innerHTML = GRADE_LIST.map(g => `<label class="grd-check-item"><input type="checkbox" name="gradeCheck" value="${g}" />${g}</label>`).join("");
  }

  // ── User dropdown with search for grade assignment
  const gradeUserDropdown = document.getElementById("gradeUserDropdown");
  const gradeUserSearch   = document.getElementById("gradeUserSearch");
  const gradeUserHidden   = document.getElementById("gradeUser");
  const gradeUserList     = document.getElementById("gradeUserList");

  function getAccountsList() {
    const accs = safeParse("ps_accounts", []);
    // Include admin + all accounts
    const list = [{ username: "admin", prenom: "Admin", nom: "" }];
    accs.forEach(a => { if (a.username !== "admin") list.push(a); });
    return list;
  }

  function renderGradeUserList(filter) {
    if (!gradeUserList) return;
    const accs = getAccountsList();
    const q = (filter || "").toLowerCase();
    const filtered = q ? accs.filter(a => (a.username + " " + (a.prenom || "") + " " + (a.nom || "")).toLowerCase().includes(q)) : accs;
    gradeUserList.innerHTML = "";
    if (!filtered.length) {
      gradeUserList.innerHTML = '<div class="grd-user-item" style="color:var(--text-muted);cursor:default">Aucun utilisateur trouvé</div>';
      return;
    }
    filtered.forEach(a => {
      const div = document.createElement("div");
      div.className = "grd-user-item";
      div.dataset.username = a.username;
      div.innerHTML = `<div>${escHTML(a.prenom || "")} ${escHTML(a.nom || "")}</div><div class="grd-user-sub">@${escHTML(a.username)}</div>`;
      div.addEventListener("click", () => {
        gradeUserHidden.value = a.username;
        gradeUserSearch.value = (a.prenom || "") + " " + (a.nom || "") + " (@" + a.username + ")";
        gradeUserDropdown.classList.remove("open");
        // Pre-check grades the user already has
        const userGrades = grades.filter(g => g.user === a.username).map(g => g.grade);
        document.querySelectorAll('input[name="gradeCheck"]').forEach(cb => {
          cb.checked = userGrades.includes(cb.value);
        });
      });
      gradeUserList.appendChild(div);
    });
  }

  if (gradeUserSearch) {
    gradeUserSearch.addEventListener("focus", () => {
      gradeUserDropdown.classList.add("open");
      renderGradeUserList(gradeUserSearch.value);
    });
    gradeUserSearch.addEventListener("input", () => {
      gradeUserDropdown.classList.add("open");
      gradeUserHidden.value = "";
      renderGradeUserList(gradeUserSearch.value);
    });
    document.addEventListener("click", e => {
      if (!gradeUserDropdown.contains(e.target)) gradeUserDropdown.classList.remove("open");
    });
  }

  // Render permission select + checkboxes
  const permGradeSelect = document.getElementById("permGradeSelect");
  const permChecksEl    = document.getElementById("permChecks");

  if (permGradeSelect) {
    permGradeSelect.innerHTML = GRADE_LIST.map(g => `<option value="${g}">${g}</option>`).join("");
    permGradeSelect.addEventListener("change", renderPermChecks);
  }

  function renderPermChecks() {
    if (!permChecksEl || !permGradeSelect) return;
    const sel = permGradeSelect.value;
    const active = gradePermissions[sel] || [];
    permChecksEl.innerHTML = PERM_LIST.map(p => `<label class="grd-check-item"><input type="checkbox" name="permCheck" value="${p}" ${active.includes(p) ? "checked" : ""} />${p}</label>`).join("");
  }
  renderPermChecks();

  // Save permissions
  const permSaveBtn  = document.getElementById("permSaveBtn");
  const permResetBtn = document.getElementById("permResetBtn");

  if (permSaveBtn) permSaveBtn.addEventListener("click", () => {
    const sel = permGradeSelect.value;
    const checked = [...document.querySelectorAll('input[name="permCheck"]:checked')].map(c => c.value);
    gradePermissions[sel] = checked;
    localStorage.setItem("ps_grade_permissions", JSON.stringify(gradePermissions));
    showToast("Permissions sauvegardées pour " + sel + " !");
  });

  if (permResetBtn) permResetBtn.addEventListener("click", () => {
    const sel = permGradeSelect.value;
    gradePermissions[sel] = (DEFAULT_PERMS[sel] || []).slice();
    localStorage.setItem("ps_grade_permissions", JSON.stringify(gradePermissions));
    renderPermChecks();
    showToast("Permissions réinitialisées pour " + sel + " !");
  });

  // Render commission fields
  function renderCommFields() {
    const container = document.getElementById("commissionFields");
    if (!container) return;
    container.innerHTML = GRADE_LIST.map(g => `<div class="grd-row" style="margin-bottom:10px;align-items:center">
      <div class="grd-col" style="flex:2"><label class="grd-label" style="margin:0">${g}</label></div>
      <div class="grd-col" style="flex:1"><input type="number" class="grd-input" data-comm-grade="${g}" value="${gradeCommissions[g] || 0}" min="0" max="100" style="text-align:center" /> </div>
      <div class="grd-col" style="flex:0 0 30px;color:var(--text-muted)">%</div>
    </div>`).join("");
  }
  renderCommFields();

  const commSaveBtn = document.getElementById("commSaveBtn");
  const commResetBtn = document.getElementById("commResetBtn");

  if (commSaveBtn) commSaveBtn.addEventListener("click", () => {
    GRADE_LIST.forEach(g => {
      const input = document.querySelector(`input[data-comm-grade="${g}"]`);
      if (input) gradeCommissions[g] = Number(input.value) || 0;
    });
    localStorage.setItem("ps_grade_commissions", JSON.stringify(gradeCommissions));
    showToast("Commissions sauvegardées !");
  });

  if (commResetBtn) commResetBtn.addEventListener("click", () => {
    gradeCommissions = JSON.parse(JSON.stringify(DEFAULT_COMMISSIONS));
    localStorage.setItem("ps_grade_commissions", JSON.stringify(gradeCommissions));
    renderCommFields();
    showToast("Commissions réinitialisées !");
  });

  // Grade form submit
  if (gradeForm) gradeForm.addEventListener("submit", e => {
    e.preventDefault();
    const user = document.getElementById("gradeUser").value.trim();
    const checked = [...document.querySelectorAll('input[name="gradeCheck"]:checked')].map(c => c.value);
    if (!user) { showToast("Veuillez sélectionner un utilisateur."); return; }
    // Add new grades
    checked.forEach(grade => {
      const existing = grades.find(g => g.user === user && g.grade === grade);
      if (!existing) { grades.push({ user, grade, date: new Date().toLocaleDateString("fr-FR") }); }
    });
    // Remove unchecked grades
    const unchecked = GRADE_LIST.filter(g => !checked.includes(g));
    unchecked.forEach(grade => {
      const idx = grades.findIndex(g => g.user === user && g.grade === grade);
      if (idx !== -1) grades.splice(idx, 1);
    });
    localStorage.setItem("ps_grades", JSON.stringify(grades));
    showToast("Grades mis à jour pour " + user + " !");
    logAction("Grades mis à jour pour " + user);
    gradeForm.reset();
    if (gradeUserSearch) gradeUserSearch.value = "";
    renderGrades();
  });

  // Search filter
  const gradeSearch = document.getElementById("gradeSearch");
  if (gradeSearch) gradeSearch.addEventListener("input", () => renderGrades(gradeSearch.value));

  function renderGrades(filter) {
    const body = document.getElementById("gradeBody");
    const empty = document.getElementById("noGrades");
    if (!body) return;
    body.innerHTML = "";
    const q = (filter || "").toLowerCase();
    const filtered = q ? grades.filter(g => (g.user + " " + g.grade).toLowerCase().includes(q)) : grades;
    if (!filtered.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    filtered.forEach((g, i) => {
      const realIdx = grades.indexOf(g);
      body.innerHTML += `<tr><td>${escHTML(g.user)}</td><td>${escHTML(g.grade)}</td><td>${escHTML(g.date)}</td><td><button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px" onclick="removeGrade(${realIdx})">Retirer</button></td></tr>`;
    });
  }
  window.removeGrade = async function(i) {
    if (!await confirmAction("Retirer ce grade ?")) return;
    grades.splice(i, 1);
    localStorage.setItem("ps_grades", JSON.stringify(grades));
    renderGrades();
    logAction("Grade retiré (index " + i + ")");
    showToast("Grade retiré.");
  };
  renderGrades();

  // ═══ RENDEZ-VOUS ═══
  function renderRdv() {
    const body = document.getElementById("rdvBody");
    const empty = document.getElementById("noRdv");
    if (!body) return;
    const rdvs = safeParse("ps_rdv", []);
    body.innerHTML = "";
    if (!rdvs.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    rdvs.forEach((r, i) => {
      body.innerHTML += `<tr><td>${escHTML(r.prenom || r.nom || "-")}</td><td>${escHTML(r.nom || "-")}</td><td>${escHTML(r.tel || "-")}</td><td>${escHTML(r.raison || "-")}</td><td><button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px" onclick="removeRdv(${i})">Supprimer</button></td></tr>`;
    });
  }
  window.removeRdv = async function(i) {
    if (!await confirmAction("Supprimer ce rendez-vous ?")) return;
    const rdvs = safeParse("ps_rdv", []);
    rdvs.splice(i, 1);
    localStorage.setItem("ps_rdv", JSON.stringify(rdvs));
    renderRdv();
    showToast("Rendez-vous supprimé.");
    logAction("RDV supprimé (index " + i + ")");
  };
  const clearRdvBtn = document.getElementById("clearRdv");
  if (clearRdvBtn) clearRdvBtn.addEventListener("click", async () => { if (!await confirmAction("Supprimer TOUS les rendez-vous ?")) return; localStorage.setItem("ps_rdv", "[]"); renderRdv(); logAction("Tous les RDV supprimés"); showToast("Tous les RDV supprimés."); });
  renderRdv();

  // ═══ RECRUTEMENT (CANDIDATURES) ═══
  function renderCandidatures(filter) {
    const pendingList = document.getElementById("recPendingList");
    const doneList = document.getElementById("recDoneList");
    const noPending = document.getElementById("noRecPending");
    const noDone = document.getElementById("noRecDone");
    if (!pendingList) return;
    const cands = safeParse("ps_candidatures", []);
    const notes = safeParse("ps_rec_notes", {});
    const f = (filter || "").toLowerCase();

    const pending = cands.filter(c => !c.treated);
    const done = cands.filter(c => c.treated);

    function matchFilter(c) {
      if (!f) return true;
      return (c.nom || "").toLowerCase().includes(f) ||
             (c.disponibilites || "").toLowerCase().includes(f) ||
             (c.presentation || "").toLowerCase().includes(f);
    }

    function renderCard(c, idx, showTreatBtn) {
      const badge = c.treated
        ? '<span class="rec-badge done">TRAITÉE</span>'
        : '<span class="rec-badge pending">EN ATTENTE</span>';
      const note = notes[idx] || "";
      const d = new Date();
      const createdAt = c.createdAt || c.date || "-";
      return `<div class="candidature-card">
        <h4>${escHTML(c.nom || "Sans nom")} ${badge}</h4>
        <p>Date de naissance : ${escHTML(c.dateNaissance || "-")} · Téléphone : ${escHTML(c.telephone || "-")}</p>
        <p>Disponibilités : ${escHTML(c.disponibilites || "-")}</p>
        <p>Présentation : ${escHTML(c.presentation || "-")}</p>
        <p>Motivations : ${escHTML(c.motivations || "-")}</p>
        <p>Créée le : ${escHTML(createdAt)}</p>
        <div class="rec-note-wrap">
          <textarea class="rec-note-area" placeholder="Ajouter une note..." id="recNote${idx}">${note}</textarea>
          <button class="rec-note-save" onclick="saveRecNote(${idx})">💾</button>
        </div>
        <div class="candidature-actions">
          ${showTreatBtn ? `<button class="rec-btn-treat" onclick="treatCandidature(${idx})">Marquer comme traitée</button>` : ''}
          <button class="rec-btn-delete" onclick="removeCandidature(${idx})">Supprimer</button>
        </div>
      </div>`;
    }

    // Pending
    const filteredPending = [];
    cands.forEach((c, i) => { if (!c.treated && matchFilter(c)) filteredPending.push({c, i}); });
    pendingList.innerHTML = "";
    if (!filteredPending.length) { noPending.classList.remove("hidden"); }
    else { noPending.classList.add("hidden"); filteredPending.forEach(({c, i}) => pendingList.innerHTML += renderCard(c, i, true)); }

    // Done
    const filteredDone = [];
    cands.forEach((c, i) => { if (c.treated && matchFilter(c)) filteredDone.push({c, i}); });
    doneList.innerHTML = "";
    if (!filteredDone.length) { noDone.classList.remove("hidden"); }
    else { noDone.classList.add("hidden"); filteredDone.forEach(({c, i}) => doneList.innerHTML += renderCard(c, i, false)); }
  }

  window.treatCandidature = function(i) {
    const cands = safeParse("ps_candidatures", []);
    if (cands[i]) { cands[i].treated = true; localStorage.setItem("ps_candidatures", JSON.stringify(cands)); }
    renderCandidatures(document.getElementById("recSearch") ? document.getElementById("recSearch").value : "");
    showToast("Candidature marquée comme traitée.");
  };

  window.removeCandidature = async function(i) {
    if (!await confirmAction("Supprimer cette candidature ?")) return;
    const cands = safeParse("ps_candidatures", []);
    cands.splice(i, 1);
    localStorage.setItem("ps_candidatures", JSON.stringify(cands));
    // Shift notes
    const notes = safeParse("ps_rec_notes", {});
    const newNotes = {};
    Object.keys(notes).forEach(k => { const ki = parseInt(k); if (ki < i) newNotes[ki] = notes[ki]; else if (ki > i) newNotes[ki-1] = notes[ki]; });
    localStorage.setItem("ps_rec_notes", JSON.stringify(newNotes));
    renderCandidatures(document.getElementById("recSearch") ? document.getElementById("recSearch").value : "");
    showToast("Candidature supprimée.");
    logAction("Candidature supprimée (index " + i + ")");
  };

  window.saveRecNote = function(i) {
    const notes = safeParse("ps_rec_notes", {});
    const el = document.getElementById("recNote" + i);
    if (el) { notes[i] = el.value; localStorage.setItem("ps_rec_notes", JSON.stringify(notes)); showToast("Note sauvegardée."); }
  };

  const recSearch = document.getElementById("recSearch");
  if (recSearch) recSearch.addEventListener("input", () => renderCandidatures(recSearch.value));
  renderCandidatures();

  // ═══ COMPTES ═══
  const cptSearch = document.getElementById("cptSearch");
  const cptDelForm = document.getElementById("cptDelForm");

  function renderComptes(filter) {
    const container = document.getElementById("comptesCards");
    const empty = document.getElementById("noComptes");
    if (!container) return;
    const accounts = safeParse("ps_accounts", []);
    const grades = safeParse("ps_grades", []);
    const q = (filter || "").toLowerCase();
    const filtered = q ? accounts.filter(a => (a.prenom + " " + a.nom + " " + a.username + " " + (a.idPerso || "")).toLowerCase().includes(q)) : accounts;
    container.innerHTML = "";
    if (!filtered.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    filtered.forEach(a => {
      const g = grades.find(g => g.user === a.username);
      const badgeHTML = g ? `<span class="cpt-badge">${escHTML(g.grade)}</span>` : '';
      const card = document.createElement("div");
      card.className = "cpt-account-card";
      card.style.cursor = "pointer";
      card.innerHTML = `<div class="cpt-account-info"><strong>${escHTML(a.prenom || "")} ${escHTML(a.nom || "")}</strong><span class="cpt-account-meta">@${escHTML(a.username)} · ID ${escHTML(a.idPerso || "-")}</span></div>
        <div class="cpt-account-badges">${badgeHTML}</div>`;
      card.addEventListener("click", () => {
        const delInput = document.getElementById("cptDelUser");
        if (delInput) { delInput.value = a.username; delInput.focus(); }
      });
      container.appendChild(card);
    });
  }

  if (cptSearch) cptSearch.addEventListener("input", () => renderComptes(cptSearch.value));

  if (cptDelForm) cptDelForm.addEventListener("submit", async e => {
    e.preventDefault();
    const target = document.getElementById("cptDelUser").value.trim();
    if (!target) return;
    const currentUser = sessionStorage.getItem("ps_user");
    if (target === currentUser) { showToast("Vous ne pouvez pas supprimer votre propre compte."); return; }
    if (!await confirmAction("Supprimer le compte \"" + target + "\" ? Cette action est irréversible.")) return;
    const accounts = safeParse("ps_accounts", []);
    const idx = accounts.findIndex(a => a.username === target);
    if (idx === -1) { showToast("Compte introuvable."); return; }
    accounts.splice(idx, 1);
    localStorage.setItem("ps_accounts", JSON.stringify(accounts));
    showToast("Compte \"" + target + "\" supprimé.");
    logAction("Compte supprimé : " + target);
    cptDelForm.reset();
    renderComptes();
  });

  // Sauvegarde & Restauration
  const btnExport = document.getElementById("btnExport");
  const btnImportTrigger = document.getElementById("btnImportTrigger");
  const btnImportFile = document.getElementById("btnImportFile");

  if (btnExport) btnExport.addEventListener("click", () => {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key.startsWith("ps_")) data[key] = localStorage.getItem(key);
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "pawnshop-backup-" + new Date().toISOString().slice(0,10) + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Export terminé !");
  });

  if (btnImportTrigger) btnImportTrigger.addEventListener("click", () => btnImportFile.click());
  if (btnImportFile) btnImportFile.addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = JSON.parse(ev.target.result);
        Object.keys(data).forEach(key => { if (key.startsWith("ps_")) localStorage.setItem(key, data[key]); });
        showToast("Import réussi ! Rechargement...");
        setTimeout(() => location.reload(), 800);
      } catch { showToast("Fichier JSON invalide."); }
    };
    reader.readAsText(file);
    btnImportFile.value = "";
  });

  renderComptes();

  // ═══ MOT DE PASSE ═══
  const mdpChangeForm = document.getElementById("mdpChangeForm");
  if (mdpChangeForm) mdpChangeForm.addEventListener("submit", async e => {
    e.preventDefault();
    const target = document.getElementById("mdpUser").value.trim();
    const newPwd = document.getElementById("mdpNew").value.trim();
    if (!target || !newPwd) return;
    const accounts = safeParse("ps_accounts", []);
    const acc = accounts.find(a => a.username === target);
    if (!acc) { showToast("Compte introuvable."); return; }
    acc.password = await hashPassword(newPwd);
    localStorage.setItem("ps_accounts", JSON.stringify(accounts));
    showToast("Mot de passe modifié pour " + target + " !");
    logAction("MDP modifié pour " + target);
    mdpChangeForm.reset();
  });

  function renderResets() {
    const body = document.getElementById("resetsBody");
    const empty = document.getElementById("noResets");
    if (!body) return;
    const resets = safeParse("ps_resets", []);
    body.innerHTML = "";
    if (!resets.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    resets.slice().reverse().forEach((r, i) => {
      const realIdx = resets.length - 1 - i;
      body.innerHTML += `<tr><td>${escHTML(r.date)}</td><td>${escHTML(r.username)}</td><td>${escHTML(r.precision || "-")}</td><td><button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px" onclick="removeReset(${realIdx})">Supprimer</button></td></tr>`;
    });
  }
  window.removeReset = function(i) {
    const resets = safeParse("ps_resets", []);
    resets.splice(i, 1);
    localStorage.setItem("ps_resets", JSON.stringify(resets));
    renderResets();
    showToast("Demande supprimée.");
  };
  const clearResetsBtn = document.getElementById("clearResets");
  if (clearResetsBtn) clearResetsBtn.addEventListener("click", () => { localStorage.setItem("ps_resets", "[]"); renderResets(); showToast("Toutes les demandes supprimées."); });
  renderResets();

  // ═══ PAIES (ADMIN) ═══
  const paieForm = document.getElementById("paieForm");
  const paiesAdm = safeParse("ps_paies_admin", []);

  // Pre-fill datetime field with current date/time
  const paieDateInput = document.getElementById("paieDate");
  if (paieDateInput) {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    paieDateInput.value = now.toISOString().slice(0, 16);
  }

  if (paieForm) paieForm.addEventListener("submit", e => {
    e.preventDefault();
    const usr = document.getElementById("paieUser").value.trim();
    const montant = Number(document.getElementById("paieMontant").value);
    const payeur = document.getElementById("paiePayeur").value.trim();
    const dateVal = document.getElementById("paieDate").value;
    if (!usr || !montant || !payeur || !dateVal) return;
    const dateObj = new Date(dateVal);
    const dateStr = dateObj.toLocaleDateString("fr-FR") + " " + dateObj.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const entry = { date: dateStr, user: usr, payeur, montant };
    paiesAdm.push(entry);
    localStorage.setItem("ps_paies_admin", JSON.stringify(paiesAdm));
    // Also push to the employee's personal payes
    const userPayes = safeParse("ps_payes_" + usr, []);
    userPayes.push({ date: dateStr, montant, emetteur: payeur, payeur });
    localStorage.setItem("ps_payes_" + usr, JSON.stringify(userPayes));
    showToast("Paie enregistrée pour " + usr + " !");
    logAction("Paie enregistrée : " + montant + "$ pour " + usr);
    paieForm.reset();
    if (paieDateInput) { const n = new Date(); n.setMinutes(n.getMinutes() - n.getTimezoneOffset()); paieDateInput.value = n.toISOString().slice(0, 16); }
    renderPaiesAdm();
  });

  function renderPaiesAdm() {
    const list = document.getElementById("paiesAdmList");
    const empty = document.getElementById("noPaiesAdm");
    if (!list) return;
    list.innerHTML = "";
    if (!paiesAdm.length) { empty.style.display = "block"; return; }
    empty.style.display = "none";
    paiesAdm.slice().reverse().forEach((p, ri) => {
      const realIdx = paiesAdm.length - 1 - ri;
      list.innerHTML += `<div class="cpt-account-card"><div class="cpt-account-info"><strong>${escHTML(p.user)}</strong><span class="cpt-account-meta">Payeur : ${escHTML(p.payeur)} · ${escHTML(p.date)}</span></div><div class="cpt-account-badges"><span class="cpt-badge" style="color:#4caf7a;border-color:rgba(76,175,122,.4)">$${p.montant.toLocaleString("fr-FR")}</span><button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px;color:#e05050;border-color:#e05050;margin-left:8px" onclick="removePaieAdm(${realIdx})">×</button></div></div>`;
    });
  }
  window.removePaieAdm = async function(i) {
    if (!await confirmAction("Supprimer cette paie ?")) return;
    paiesAdm.splice(i, 1);
    localStorage.setItem("ps_paies_admin", JSON.stringify(paiesAdm));
    renderPaiesAdm();
    showToast("Paie supprimée.");
    logAction("Paie supprimée (index " + i + ")");
  };
  renderPaiesAdm();

  // ═══ VENTES ═══
  const venteForm = document.getElementById("venteForm");
  const ventes = safeParse("ps_ventes", []);

  if (venteForm) venteForm.addEventListener("submit", e => {
    e.preventDefault();
    const nb = Number(document.getElementById("venteNbObj").value);
    const montant = Number(document.getElementById("venteMontant").value);
    const objet = document.getElementById("venteObjet").value.trim();
    const vendeur = user;
    if (!nb || !montant || !objet) return;
    const commRate = getCommissionRate(vendeur);
    const commission = Math.round(montant * commRate / 100);
    ventes.push({ date: new Date().toLocaleDateString("fr-FR"), objet, vendeur, nb, montant, commission, commRate });
    localStorage.setItem("ps_ventes", JSON.stringify(ventes));
    showToast("Vente enregistrée !");
    logAction("Vente enregistrée : " + objet + " (" + montant + "$)");
    venteForm.reset();
    renderVentes();
    renderTdbStats();
    renderTdbTransactions();
    renderChart();
  });

  function renderVentes() {
    const body = document.getElementById("ventesBody");
    const empty = document.getElementById("noVentes");
    if (!body) return;
    body.innerHTML = "";
    if (!ventes.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    ventes.slice().reverse().forEach((v, i) => {
      const realIdx = ventes.length - 1 - i;
      body.innerHTML += `<tr><td>${escHTML(v.date)}</td><td>${escHTML(v.objet || "-")}</td><td>${v.nb}</td><td>$${v.montant.toLocaleString("fr-FR")}</td><td>$${v.commission.toLocaleString("fr-FR")} <small style="color:var(--text-muted)">(${v.commRate || 15}%)</small></td><td><button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px" onclick="removeVente(${realIdx})">×</button></td></tr>`;
    });
  }
  window.removeVente = async function(i) {
    if (!await confirmAction("Supprimer cette vente ?")) return;
    ventes.splice(i, 1);
    localStorage.setItem("ps_ventes", JSON.stringify(ventes));
    renderVentes();
    renderTdbStats();
    renderTdbTransactions();
    showToast("Vente supprimée.");
  };
  window.clearVentesFn = async function() {
    if (!await confirmAction("Supprimer tout l'historique des ventes ?")) return;
    ventes.length = 0;
    localStorage.setItem("ps_ventes", "[]");
    renderVentes();
    showToast("Historique des ventes supprimé.");
  };
  const clearVentesBtn = document.getElementById("clearVentes");
  if (clearVentesBtn) clearVentesBtn.addEventListener("click", window.clearVentesFn);
  renderVentes();

  // ═══ ADMIN AVIS ═══
  const admAvisSearch = document.getElementById("admAvisSearch");
  const clearAllAvisBtn = document.getElementById("clearAllAvis");

  function renderAdmAvis(filter) {
    const list = document.getElementById("admAvisList");
    const empty = document.getElementById("noAdmAvis");
    if (!list) return;
    const avisData = safeParse("ps_avis", []);
    const q = (filter || "").toLowerCase();
    const filtered = q ? avisData.filter(a => (a.prenom + " " + a.nom + " " + a.msg).toLowerCase().includes(q)) : avisData;
    list.innerHTML = "";
    if (!filtered.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    filtered.forEach((a, i) => {
      const realIdx = avisData.indexOf(a);
      list.innerHTML += `<div class="adm-avis-card">
        <div class="adm-avis-info">
          <strong>${escHTML(a.prenom || "")} ${escHTML(a.nom || "")}</strong>
          <div class="adm-avis-meta">${escHTML(a.date || "-")}</div>
          <div class="adm-avis-stars">${"★".repeat(a.note || 0)}${"☆".repeat(5 - (a.note || 0))}</div>
          <p class="adm-avis-text">${escHTML(a.msg || "")}</p>
        </div>
        <div class="adm-avis-actions">
          <button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px;color:#e05050;border-color:#e05050" onclick="removeAdmAvis(${realIdx})">Supprimer</button>
        </div>
      </div>`;
    });
  }

  window.removeAdmAvis = async function(i) {
    if (!await confirmAction("Supprimer cet avis ?")) return;
    const avisData = safeParse("ps_avis", []);
    avisData.splice(i, 1);
    localStorage.setItem("ps_avis", JSON.stringify(avisData));
    renderAdmAvis(admAvisSearch ? admAvisSearch.value : "");
    showToast("Avis supprimé.");
  };

  if (admAvisSearch) admAvisSearch.addEventListener("input", () => renderAdmAvis(admAvisSearch.value));
  if (clearAllAvisBtn) clearAllAvisBtn.addEventListener("click", async () => {
    if (!await confirmAction("Supprimer TOUS les avis ?")) return;
    localStorage.setItem("ps_avis", "[]");
    renderAdmAvis();
    showToast("Tous les avis supprimés.");
  });
  renderAdmAvis();

  // ═══ ADMIN CATALOGUE ═══
  const admCatForm = document.getElementById("admCatForm");
  const admCatSearch = document.getElementById("admCatSearch");
  let customArticles = safeParse("ps_custom_articles", []);
  let deletedArticleIds = safeParse("ps_deleted_articles", []);

  function getAllArticles() {
    const base = (typeof ARTICLES !== "undefined") ? ARTICLES.filter(a => !deletedArticleIds.includes(a.id)) : [];
    return [...base, ...customArticles];
  }

  function renderAdmCat(filter) {
    const list = document.getElementById("admCatList");
    const empty = document.getElementById("noAdmCat");
    const countEl = document.getElementById("admCatCount");
    if (!list) return;
    const all = getAllArticles();
    const q = (filter || "").toLowerCase();
    const filtered = q ? all.filter(a => (a.titre + " " + a.categorie + " " + a.emoji).toLowerCase().includes(q)) : all;
    if (countEl) countEl.textContent = all.length + " article" + (all.length > 1 ? "s" : "");
    list.innerHTML = "";
    if (!filtered.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    const fmtCat = c => ({bijoux:"Bijoux",montres:"Montres",electronique:"Électronique",instruments:"Instruments",collection:"Collection"}[c] || c);
    filtered.forEach(a => {
      const isCustom = customArticles.some(c => c.id === a.id);
      const statusBadge = a.statut === "vendu"
        ? '<span class="cpt-badge" style="color:#e05050;border-color:rgba(224,80,80,.4)">Indisponible</span>'
        : '<span class="cpt-badge" style="color:#4caf7a;border-color:rgba(76,175,122,.4)">Dispo</span>';
      const imgPart = a.image ? `<img src="${escHTML(a.image)}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:6px">` : `<span class="adm-cat-emoji">${escHTML(a.emoji)}</span>`;
      list.innerHTML += `<div class="adm-cat-card">
        <div class="adm-cat-left">
          ${imgPart}
          <div class="adm-cat-info">
            <strong>${escHTML(a.titre)}</strong>
            <span>${fmtCat(a.categorie)} · Réf: ${escHTML(a.ref || "-")}</span>
          </div>
        </div>
        <div class="adm-cat-right">
          <span class="adm-cat-price">$${a.prix.toLocaleString("fr-FR")}</span>
          ${statusBadge}
          <button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px" onclick="editArticle(${a.id})">✏️</button>
          <button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px;color:#e05050;border-color:#e05050" onclick="${isCustom ? `removeCustomArticle(${a.id})` : `removeBaseArticle(${a.id})`}">Supprimer</button>
        </div>
      </div>`;
    });
  }

  let editingArticleId = null;

  window.editArticle = function(id) {
    const all = getAllArticles();
    const a = all.find(x => x.id === id);
    if (!a || !admCatForm) return;
    editingArticleId = id;
    document.getElementById("catEmoji").value = a.emoji || "";
    document.getElementById("catTitre").value = a.titre || "";
    document.getElementById("catCategorie").value = a.categorie || "bijoux";
    document.getElementById("catPrix").value = a.prix || 0;
    document.getElementById("catStatut").value = a.statut || "dispo";
    document.getElementById("catDesc").value = a.description || "";
    if (a.image) {
      window._catImageBase64 = a.image;
      const prev = document.getElementById("catImagePreview");
      const ph = document.getElementById("catUploadPlaceholder");
      const rmBtn = document.getElementById("catImageRemove");
      if (prev) { prev.src = a.image; prev.style.display = "block"; }
      if (ph) ph.style.display = "none";
      if (rmBtn) rmBtn.style.display = "";
    }
    const submitBtn = admCatForm.querySelector("button[type=submit], .auth-submit");
    if (submitBtn) submitBtn.textContent = "Modifier l'article";
    admCatForm.scrollIntoView({ behavior: "smooth" });
  };

  if (admCatForm) admCatForm.addEventListener("submit", e => {
    e.preventDefault();
    const all = getAllArticles();
    const cat = document.getElementById("catCategorie").value;
    const articleData = {
      emoji: document.getElementById("catEmoji").value.trim() || "📦",
      titre: document.getElementById("catTitre").value.trim(),
      categorie: cat,
      prix: Number(document.getElementById("catPrix").value),
      statut: document.getElementById("catStatut").value,
      description: document.getElementById("catDesc").value.trim()
    };
    if (window._catImageBase64) articleData.image = window._catImageBase64;

    if (editingArticleId !== null) {
      // Mode édition
      const isCustom = customArticles.some(c => c.id === editingArticleId);
      if (isCustom) {
        const idx = customArticles.findIndex(c => c.id === editingArticleId);
        if (idx !== -1) Object.assign(customArticles[idx], articleData);
      } else {
        // Article de base → le supprimer des bases et le recréer en custom
        deletedArticleIds.push(editingArticleId);
        localStorage.setItem("ps_deleted_articles", JSON.stringify(deletedArticleIds));
        const baseArt = (typeof ARTICLES !== "undefined") ? ARTICLES.find(a => a.id === editingArticleId) : null;
        const merged = Object.assign({}, baseArt || {}, articleData, { id: editingArticleId });
        customArticles.push(merged);
      }
      localStorage.setItem("ps_custom_articles", JSON.stringify(customArticles));
      showToast("Article modifié !");
      logAction("Article modifié (id " + editingArticleId + ")");
      editingArticleId = null;
      const submitBtn = admCatForm.querySelector("button[type=submit], .auth-submit");
      if (submitBtn) submitBtn.textContent = "Ajouter l'article";
    } else {
      // Mode ajout
      const maxId = all.length ? Math.max(...all.map(a => a.id)) : 0;
      const prefixes = {bijoux:"BJ",montres:"MT",electronique:"EL",instruments:"IN",collection:"CO"};
      const catCount = all.filter(a => a.categorie === cat).length + 1;
      const ref = (prefixes[cat] || "XX") + "-" + String(catCount).padStart(3, "0");
      articleData.id = maxId + 1;
      articleData.ref = ref;
      customArticles.push(articleData);
      localStorage.setItem("ps_custom_articles", JSON.stringify(customArticles));
      showToast("Article ajouté au catalogue !");
      logAction("Article ajouté : " + articleData.titre);
    }
    admCatForm.reset();
    window._catImageBase64 = null;
    const prev = document.getElementById("catImagePreview");
    const ph = document.getElementById("catUploadPlaceholder");
    const rmBtn = document.getElementById("catImageRemove");
    if(prev){prev.style.display="none";prev.src="";}
    if(ph) ph.style.display="";
    if(rmBtn) rmBtn.style.display="none";
    renderAdmCat();
  });

  window.removeCustomArticle = function(id) {
    customArticles = customArticles.filter(a => a.id !== id);
    localStorage.setItem("ps_custom_articles", JSON.stringify(customArticles));
    renderAdmCat(admCatSearch ? admCatSearch.value : "");
    showToast("Article supprimé du catalogue.");
    logAction("Article custom supprimé (id " + id + ")");
  };

  window.removeBaseArticle = function(id) {
    deletedArticleIds.push(id);
    localStorage.setItem("ps_deleted_articles", JSON.stringify(deletedArticleIds));
    renderAdmCat(admCatSearch ? admCatSearch.value : "");
    showToast("Article supprimé du catalogue.");
    logAction("Article base supprimé (id " + id + ")");
  };

  if (admCatSearch) admCatSearch.addEventListener("input", () => renderAdmCat(admCatSearch.value));
  renderAdmCat();

  // ═══ ADMIN STOCK ═══
  const stockMvtForm = document.getElementById("stockMvtForm");
  const stockSearch  = document.getElementById("stockSearch");
  let stockMvts = safeParse("ps_stock", []);

  function renderStockStats() {
    const entrees = stockMvts.filter(m => m.type === "entree").reduce((s, m) => s + m.qte, 0);
    const sorties = stockMvts.filter(m => m.type === "sortie").reduce((s, m) => s + m.qte, 0);
    const total = entrees - sorties;
    document.getElementById("stockTotal").textContent = total;
    document.getElementById("stockEntrees").textContent = entrees;
    document.getElementById("stockSorties").textContent = sorties;
    document.getElementById("stockValeur").textContent = "$0";
  }

  function renderStock(filter) {
    const body = document.getElementById("stockBody");
    const empty = document.getElementById("noStock");
    if (!body) return;
    const q = (filter || "").toLowerCase();
    const filtered = q ? stockMvts.filter(m => (m.article + " " + m.resp + " " + m.motif + " " + m.type).toLowerCase().includes(q)) : stockMvts;
    body.innerHTML = "";
    if (!filtered.length) { empty.classList.remove("hidden"); renderStockStats(); return; }
    empty.classList.add("hidden");
    filtered.slice().reverse().forEach((m, ri) => {
      const realIdx = stockMvts.indexOf(m);
      const typeBadge = m.type === "entree"
        ? '<span style="color:#4caf7a;font-weight:700">📥 Entrée</span>'
        : '<span style="color:#e05050;font-weight:700">📤 Sortie</span>';
      body.innerHTML += `<tr><td>${escHTML(m.date)}</td><td>${typeBadge}</td><td>${escHTML(m.article)}</td><td>${m.qte}</td><td>${escHTML(m.resp)}</td><td>${escHTML(m.motif || "-")}</td><td><button class="btn btn-outline" style="font-size:.72rem;padding:4px 10px" onclick="removeStockMvt(${realIdx})">×</button></td></tr>`;
    });
    renderStockStats();
  }

  if (stockMvtForm) stockMvtForm.addEventListener("submit", e => {
    e.preventDefault();
    const type = document.getElementById("stockType").value;
    const article = document.getElementById("stockArticle").value.trim();
    const qte = Number(document.getElementById("stockQte").value);
    const resp = document.getElementById("stockResp").value.trim();
    const motif = document.getElementById("stockMotif").value.trim();
    if (!article || !qte || !resp) return;
    const now = new Date();
    const dateStr = now.toLocaleDateString("fr-FR") + " " + now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    stockMvts.push({ type, article, qte, resp, motif, date: dateStr });
    localStorage.setItem("ps_stock", JSON.stringify(stockMvts));
    showToast((type === "entree" ? "Entrée" : "Sortie") + " enregistrée !");
    stockMvtForm.reset();
    renderStock();
  });

  window.removeStockMvt = async function(i) {
    if (!await confirmAction("Supprimer ce mouvement de stock ?")) return;
    stockMvts.splice(i, 1);
    localStorage.setItem("ps_stock", JSON.stringify(stockMvts));
    renderStock(stockSearch ? stockSearch.value : "");
    showToast("Mouvement supprimé.");
  };

  const clearStockBtn = document.getElementById("clearStock");
  if (clearStockBtn) clearStockBtn.addEventListener("click", async () => {
    if (!await confirmAction("Supprimer tout l'historique du stock ?")) return;
    stockMvts.length = 0;
    localStorage.setItem("ps_stock", "[]");
    renderStock();
    showToast("Historique du stock supprimé.");
  });

  if (stockSearch) stockSearch.addEventListener("input", () => renderStock(stockSearch.value));
  renderStock();

  // ═══ CSV EXPORT ═══
  function exportCSV(filename, headers, rows) {
    const bom = "\uFEFF";
    const csv = bom + [headers.join(";"), ...rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(";"))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Export CSV terminé !");
  }

  const btnExportAvisCSV = document.getElementById("btnExportAvisCSV");
  if (btnExportAvisCSV) btnExportAvisCSV.addEventListener("click", () => {
    const data = safeParse("ps_avis", []);
    exportCSV("avis.csv", ["Prénom","Nom","Date","Note","Message"], data.map(a => [a.prenom, a.nom, a.date, a.note, a.msg]));
  });

  const btnExportRdvCSV = document.getElementById("btnExportRdvCSV");
  if (btnExportRdvCSV) btnExportRdvCSV.addEventListener("click", () => {
    const data = safeParse("ps_rdv", []);
    exportCSV("rdv.csv", ["Prénom","Nom","Téléphone","Raison","Date"], data.map(r => [r.prenom, r.nom, r.tel, r.raison, r.date]));
  });

  const btnExportCandCSV = document.getElementById("btnExportCandCSV");
  if (btnExportCandCSV) btnExportCandCSV.addEventListener("click", () => {
    const data = safeParse("ps_candidatures", []);
    exportCSV("candidatures.csv", ["Nom","Date naissance","Téléphone","Disponibilités","Présentation","Motivations","Date","Traitée"], data.map(c => [c.nom, c.dateNaissance, c.telephone, c.disponibilites, c.presentation, c.motivations, c.date, c.treated ? "Oui" : "Non"]));
  });

  const btnExportVentesCSV = document.getElementById("btnExportVentesCSV");
  if (btnExportVentesCSV) btnExportVentesCSV.addEventListener("click", () => {
    exportCSV("ventes.csv", ["Date","Objet","Vendeur","Nb","Montant","Commission","Taux"], ventes.map(v => [v.date, v.objet, v.vendeur, v.nb, v.montant, v.commission, v.commRate + "%"]));
  });

  const btnExportStockCSV = document.getElementById("btnExportStockCSV");
  if (btnExportStockCSV) btnExportStockCSV.addEventListener("click", () => {
    exportCSV("stock.csv", ["Date","Type","Article","Quantité","Responsable","Motif"], stockMvts.map(m => [m.date, m.type, m.article, m.qte, m.resp, m.motif]));
  });

  // ═══ JOURNAL D'ACTIVITÉ ═══
  function renderAuditLog() {
    const body = document.getElementById("auditLogBody");
    const empty = document.getElementById("noAuditLog");
    if (!body) return;
    const logs = safeParse("ps_audit_log", []);
    body.innerHTML = "";
    if (!logs.length) { empty.classList.remove("hidden"); return; }
    empty.classList.add("hidden");
    logs.slice().reverse().forEach(l => {
      body.innerHTML += `<tr><td>${escHTML(l.date)}</td><td>${escHTML(l.user)}</td><td>${escHTML(l.action)}</td></tr>`;
    });
  }
  const clearAuditBtn = document.getElementById("clearAuditLog");
  if (clearAuditBtn) clearAuditBtn.addEventListener("click", async () => {
    if (!await confirmAction("Supprimer tout le journal ?")) return;
    localStorage.setItem("ps_audit_log", "[]");
    renderAuditLog();
    showToast("Journal vidé.");
  });
  renderAuditLog();
}

// ── Active le filtre statut par boutons stylés (plus de select), synchronise avec le JS catalogue.
const statutBtns = document.querySelectorAll('.statut-btn');
if (statutBtns.length) {
  statutBtns.forEach(btn => btn.addEventListener('click', () => {
    statutBtns.forEach(x => x.classList.remove('active'));
    btn.classList.add('active');
    statutFiltre = btn.dataset.statut;
    currentPage = 1;
    renderCatalogue();
  }));
}

