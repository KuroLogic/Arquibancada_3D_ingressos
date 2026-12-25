(() => {
  "use strict";

  const sectors = [
    { id:"central", name:"Arquibancada Central", short:"Central", detail:"Dr. Wilson Fiel · Vista lateral", price:55, color:"#86d9ff" },
    { id:"curuzu", name:"Travessa Curuzu", short:"Curuzu", detail:"Atrás do gol · Descoberta", price:35, color:"#8edcb6" },
    { id:"chaco", name:"Travessa do Chaco", short:"Chaco", detail:"Atrás do gol · Descoberta", price:35, color:"#efc48c" },
    { id:"cativas", name:"Cadeiras Cativas", short:"Cativas", detail:"Vista lateral · Coberta", price:90, color:"#bcb6ff" }
  ];
  const match = "Paysandu × Seleção Paraense";
  const eventDate = "24 de janeiro de 2027, às 16h";
  const currency = new Intl.NumberFormat("pt-BR", { style:"currency", currency:"BRL" });
  const byId = id => document.getElementById(id);
  const make = (tag, content, className) => {
    const element = document.createElement(tag);
    if (content) element.textContent = content;
    if (className) element.className = className;
    return element;
  };
  const selector = byId("sectors");
  const markers = byId("markers");
  const canvas = byId("stadium");
  const dialog = byId("flow");
  const dialogTitle = byId("flow-title");
  const dialogContent = byId("flow-content");
  const viewLabel = byId("view-label");
  const stage = byId("stage");
  const modelStatus = byId("model-status");
  const viewControls = {
    overview: byId("overview"),
    seat: byId("seat-view"),
    facade: byId("facade-view"),
    monument: byId("monument-view")
  };
  const viewNames = {
    facade: "Av. Almirante Barroso",
    monument: "Estátua do Quarentinha"
  };
  const cameraControls = ["zoom-in", "zoom-out", "reset-camera"].map(byId);
  const sectorButtons = new Map();
  const markerButtons = new Map();
  const orderKey = "curuzu-360-demo-orders-v1";
  const methods = { pix:"Pix", card:"Cartão" };
  let selection = sectors[0];
  let quantity = 1;
  let view = "overview";
  let venue = null;

  function loadOrders() {
    try {
      const orders = JSON.parse(localStorage.getItem(orderKey) || "[]");
      if (!Array.isArray(orders)) return [];
      return orders.filter(order => order && typeof order.id === "string" &&
        sectors.some(sector => sector.id === order.sector) &&
        Number.isInteger(order.quantity) && order.quantity > 0 && order.quantity <= 6 &&
        Object.hasOwn(methods, order.method));
    } catch {
      return [];
    }
  }

  const purchases = loadOrders();

  function choose(sector) {
    selection = sector;
    render();
    if (!venue) {
      view = "seat";
      return;
    }
    setView("seat");
    const rect = stage.getBoundingClientRect();
    if (rect.bottom < Math.min(rect.height, innerHeight) * .7 || rect.top > innerHeight * .5) {
      stage.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }

  for (const sector of sectors) {
    const button = make("button", null, "sector");
    button.type = "button";
    button.style.setProperty("--sector-color", sector.color);
    const label = make("span");
    label.append(make("span", sector.name, "sector-name"), make("span", sector.detail, "sector-desc"));
    button.append(make("span", null, "sector-dot"), label, make("span", currency.format(sector.price), "sector-price"));
    button.addEventListener("click", () => choose(sector));
    selector.append(button);
    sectorButtons.set(sector.id, button);

    const marker = make("button", null, "marker");
    marker.type = "button";
    marker.hidden = true;
    marker.setAttribute("aria-label", sector.name);
    marker.style.setProperty("--sector-color", sector.color);
    marker.append(make("span"), document.createTextNode(sector.short));
    marker.addEventListener("click", () => {
      choose(sector);
      canvas.focus({ preventScroll: true });
    });
    markers.append(marker);
    markerButtons.set(sector.id, marker);
  }

  function render() {
    for (const sector of sectors) {
      const selected = String(sector === selection);
      sectorButtons.get(sector.id).setAttribute("aria-pressed", selected);
      markerButtons.get(sector.id).setAttribute("aria-pressed", selected);
    }
    byId("quantity").value = quantity;
    byId("minus").disabled = quantity <= 1;
    byId("plus").disabled = quantity >= 6;
    byId("total-price").textContent = currency.format(selection.price * quantity);
  }

  function setView(value) {
    if (!venue) return;
    view = value;
    for (const [name, button] of Object.entries(viewControls)) {
      button.setAttribute("aria-pressed", String(name === value));
    }
    viewLabel.hidden = value === "overview";
    viewLabel.textContent = viewNames[value] ?? selection.name;
    byId("stage-instruction").textContent = value === "overview"
      ? "Arraste para girar · Toque nos setores"
      : value === "seat" ? "Arraste para olhar · Toque em outro setor" : "Arraste para olhar ao redor";
    venue.setView(value, selection.id);
  }

  function positionMarkers(mode, positions) {
    markers.hidden = mode !== "overview";
    if (markers.hidden) return;
    for (const [id, button] of markerButtons) {
      const point = positions[id];
      button.hidden = !point.visible;
      button.style.left = point.x + "px";
      button.style.top = point.y + "px";
    }
  }

  function setCameraControlsEnabled(enabled) {
    for (const button of [...Object.values(viewControls), ...cameraControls]) {
      button.disabled = !enabled;
    }
  }

  function endLoading() {
    stage.setAttribute("aria-busy", "false");
    modelStatus.hidden = true;
  }

  function showFallback() {
    venue = null;
    canvas.hidden = true;
    byId("fallback").hidden = false;
    byId("stage-instruction").textContent = "Vista aérea";
    viewLabel.hidden = true;
    stage.classList.remove("is-ready");
    stage.classList.add("is-fallback");
    setCameraControlsEnabled(false);
    for (const button of markerButtons.values()) button.hidden = true;
    endLoading();
  }

  async function loadVenue() {
    setCameraControlsEnabled(false);
    try {
      const { mount } = await import("./stadium-revisao-2026.js?v=telao-voo-2026");
      venue = await mount(canvas, positionMarkers, id => choose(sectors.find(item => item.id === id)));
      canvas.addEventListener("webglcontextlost", showFallback, { once: true });
      stage.classList.add("is-ready");
      setCameraControlsEnabled(true);
      setView(view);
      endLoading();
    } catch (error) {
      console.error("Não foi possível renderizar a Curuzu em 3D.", error);
      showFallback();
    }
  }

  for (const [name, button] of Object.entries(viewControls)) {
    button.addEventListener("click", () => setView(name));
  }
  void loadVenue();
  byId("zoom-in").addEventListener("click", () => venue?.zoom(1));
  byId("zoom-out").addEventListener("click", () => venue?.zoom(-1));
  byId("reset-camera").addEventListener("click", () => venue?.reset());
  byId("minus").addEventListener("click", () => { quantity -= 1; render(); });
  byId("plus").addEventListener("click", () => { quantity += 1; render(); });

  function receipt(sector, count, order = null) {
    const element = make("div", null, "receipt");
    element.append(
      make("strong", match),
      make("p", eventDate + " · Estádio Banpará Curuzu"),
      make("p", sector.name + " · " + count + (count === 1 ? " ingresso" : " ingressos")),
      make("p", "Total simulado " + currency.format(sector.price * count))
    );
    if (order) element.append(make("p", "Pagamento simulado via " + methods[order.method]), make("code", order.id));
    return element;
  }

  function showDialog(title, ...children) {
    dialogTitle.textContent = title;
    dialogContent.replaceChildren(...children);
    if (!dialog.open) dialog.showModal();
  }

  function showTickets() {
    const items = purchases.map(order => receipt(sectors.find(sector => sector.id === order.sector), order.quantity, order));
    const detail = items.length ? "Ingressos de teste deste navegador. Uso restrito à demonstração." : "Você ainda não tem ingressos de teste neste navegador.";
    showDialog("Meus ingressos", make("p", detail, "dialog-info"), ...items);
  }

  function showConfirmation(order, persisted) {
    const sector = sectors.find(item => item.id === order.sector);
    const detail = persisted ? "Seu ingresso de teste está em Meus ingressos." : "Seu ingresso de teste está disponível enquanto esta página estiver aberta.";
    const tickets = make("button", "Ver meus ingressos", "primary");
    tickets.type = "button";
    tickets.addEventListener("click", showTickets);
    showDialog("Ingresso de teste emitido", make("p", detail, "dialog-info"), receipt(sector, order.quantity, order), tickets);
    tickets.focus();
  }

  function showCheckout() {
    const chosenSector = selection;
    const count = quantity;
    const form = make("form");
    const fieldset = make("fieldset", null, "payments");
    fieldset.append(make("legend", "Simular pagamento com"));

    for (const [value, name] of Object.entries(methods)) {
      const label = make("label");
      const input = make("input");
      input.type = "radio";
      input.name = "method";
      input.value = value;
      input.checked = value === "pix";
      label.append(input, document.createTextNode(name));
      fieldset.append(label);
    }
    const confirm = make("button", "Emitir ingresso de teste", "primary");
    confirm.type = "submit";
    form.append(fieldset, confirm);
    let submitted = false;
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (submitted) return;
      submitted = true;
      const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), value => value.toString(16).padStart(2, "0")).join("").toUpperCase();
      const order = { id:"CURUZU-TESTE-" + id, sector:chosenSector.id, quantity:count, method:new FormData(form).get("method") };
      purchases.unshift(order);
      let persisted = true;
      try {
        localStorage.setItem(orderKey, JSON.stringify(purchases));
      } catch {
        persisted = false;
      }
      showConfirmation(order, persisted);
    });
    showDialog("Revise seu pedido", make("p", "Nenhum pagamento será processado.", "dialog-info"), receipt(chosenSector, count), form);
  }

  byId("checkout").addEventListener("click", showCheckout);
  document.querySelector("[data-open-tickets]").addEventListener("click", showTickets);
  byId("close-flow").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  const siteHeader = byId("site-header");
  if (siteHeader) {
    let compact = false;
    const syncHeader = () => {
      const y = window.scrollY;
      if (!compact && y > 84) {
        compact = true;
        siteHeader.classList.add("is-compact");
      } else if (compact && y < 16) {
        compact = false;
        siteHeader.classList.remove("is-compact");
      }
    };
    window.addEventListener("scroll", syncHeader, { passive: true });
    syncHeader();
  }
  render();
})();
