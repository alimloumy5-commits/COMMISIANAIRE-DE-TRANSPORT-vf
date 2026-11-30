(() => {
  const storageKey = 'logiflow-created-records-v1';
  const read = () => {
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]'); }
    catch { return []; }
  };
  const options = values => ({options: values});
  const field = (key, label, type = 'text', extra = {}) => ({key, label, type, ...extra});
  const select = (key, label, values) => field(key, label, 'select', options(values));
  const number = (key, label, step = '1') => field(key, label, 'number', {step});
  const money = amount => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2}).format(amount) + ' MAD';
  const today = () => new Date().toISOString().slice(0, 10);
  const reference = prefix => prefix + '-' + today().slice(0, 4) + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  const types = ['CMR', 'Bons de livraison', 'Factures & devis', 'Douane', 'Listes de colisage', 'Relevés de température'];
  const folders = [];
  const customTrucks = [];
  const uploaded = new Map();
  const details = new Map();
  const offerDetails = new Map();
  const localShipments = new Set();
  const paymentTotals = new Map();
  const parseMoney = value => Number(value.replace(/[^0-9,.]/g, '').replace(',', '.'));
  const basePeriod = lfPeriod;
  lfPeriod = () => page === 'shipments' ? [...new Set([...basePeriod(), ...localShipments])] : basePeriod();

  const operations = {
    'Nouvelle expédition': {
      fields: () => [select('client', 'Client', clients.map(c => c[0])),
        field('origin', 'Ville de départ'), field('destination', 'Ville de livraison'),
        select('carrier', 'Transporteur', ['À affecter', ...carriers.map(c => c[0]), ...addedCarriers.map(c => c.name)]),
        select('zone', 'Zone', ['National', 'Europe', 'Afrique subsaharienne']),
        select('truck', 'Véhicule', truckCatalog().map(v => v.type)),
        field('goods', 'Marchandises'), number('weight', 'Poids (t)', '0.01'),
        number('pallets', 'Palettes'), number('volume', 'Volume (m³)', '0.01'),
        field('dispatch', 'Date de départ', 'date'), field('eta', 'Date de livraison prévue', 'date')],
      validate: v => v.eta < v.dispatch ? 'La livraison doit être prévue à partir de la date de départ.'
        : v.origin === v.destination ? 'Choisis deux villes différentes.' : '',
      apply(v) {
        const row = {...v, route: v.origin + ' → ' + v.destination, status: 'Planifiée', plate: '—', price: 0, cost: 0,
          scenario: 'Expédition enregistrée, départ à confirmer.'};
        lfR.push(row);
        localShipments.add(row);
        shipments.push(lfTrackingRow(row));
      },
      prefix: 'EXP', page: 'shipments'
    },
    'Nouvel appel d’offres': {
      fields: () => [select('client', 'Chargeur', clients.map(c => c[0])),
        field('origin', 'Ville de départ'), field('destination', 'Ville de livraison'),
        field('goods', 'Marchandises'), number('price', 'Tarif cible HT (MAD)'), number('weight', 'Poids (t)', '0.01'), number('pallets', 'Palettes'),
        field('date', 'Départ prévu', 'date')],
      validate: v => v.origin === v.destination ? 'Choisis deux villes différentes.' : '',
      apply(v) {
        offerDetails.set(v.ref, v);
        offers.push([v.ref, v.client, v.origin + ' → ' + v.destination, v.goods, money(v.price), lfDate(v.date), 'Ouvert', 2000]);
      },
      prefix: 'AO', page: 'offers'
    },
    'Nouveau client': {
      fields: () => [field('name', 'Entreprise'), field('contact', 'Contact principal'),
        field('email', 'E-mail', 'email'), field('phone', 'Téléphone', 'tel'),
        field('ice', 'ICE', 'text', {optional: true}), field('address', 'Adresse', 'text', {optional: true})],
      validate: v => clients.some(c => c[0].toLocaleLowerCase('fr') === v.name.toLocaleLowerCase('fr'))
        ? 'Ce client existe déjà.' : '',
      apply(v) {
        clients.push([v.name, v.contact, '0 MAD', 'Standard']);
        Object.defineProperty(clientProfiles, v.name, {configurable: true, value: {
          activity: 'Nouveau client', title: 'Contact principal', email: v.email, phone: v.phone,
          ice: v.ice || '—', address: v.address || '—', shipments: '0 mission', lanes: '—',
          payment: '—', last: '—', docs: 'À compléter'
        }});
        selected = clients.length - 1;
      },
      page: 'clients'
    },
    'Ajouter un véhicule': {
      fields: () => [field('type', 'Type de véhicule'), number('payload', 'Charge utile (t)', '0.01'),
        number('pallets', 'Palettes EUR'), number('volume', 'Volume (m³)', '0.01'),
        select('equipment', 'Équipement', ['Bâché / sec', 'Froid contrôlé'])],
      validate: v => truckCatalog().some(t => t.type.toLocaleLowerCase('fr') === v.type.toLocaleLowerCase('fr'))
        ? 'Ce type de véhicule existe déjà.' : '',
      apply: v => customTrucks.push({...v, cold: v.equipment === 'Froid contrôlé'}),
      page: 'carriers'
    },
    'Créer une facture': {
      fields: () => [select('client', 'Client', clients.map(c => c[0])),
        field('description', 'Description'), number('amount', 'Montant HT (MAD)'),
        field('date', 'Date d’échéance', 'date')],
      apply(v) {
        invoices.push([v.ref, v.client, lfDate(v.date), money(Math.round(v.amount * 1.2)), 'À payer']);
        details.set(v.ref, v);
        selectedBill = invoices.length - 1;
      },
      prefix: 'FAC', page: 'billing'
    },
    'Enregistrer un paiement': {
      fields: () => [select('invoice', 'Facture', invoices.filter(b => b[4] !== 'Payée').map(b => b[0])),
        number('amount', 'Montant reçu (MAD)', '0.01'), field('date', 'Date du règlement', 'date')],
      validate(v) {
        const bill = invoices.find(b => b[0] === v.invoice);
        const due = bill ? parseMoney(bill[3]) - (paymentTotals.get(v.invoice) || 0) : 0;
        return v.amount <= 0 || v.amount > due ? 'Le montant doit être positif et inférieur ou égal au solde enregistré.' : '';
      },
      apply(v) {
        const bill = invoices.find(b => b[0] === v.invoice);
        if (!bill) return;
        const paid = Math.round(((paymentTotals.get(v.invoice) || 0) + v.amount) * 100) / 100;
        paymentTotals.set(v.invoice, paid);
        bill[4] = paid >= parseMoney(bill[3]) ? 'Payée' : 'Partielle';
        payments.push([v.ref, bill[1], lfDate(v.date), money(v.amount), 'Reçu']);
        details.set(v.ref, v);
        selectedBill = payments.length - 1;
      },
      prefix: 'PAY', page: 'billing'
    },
    'Déclarer un litige': {
      fields: () => [select('shipment', 'Expédition concernée', lfR.map(r => r.ref)),
        select('incident', 'Type d’incident', ['Retard', 'Avarie', 'Facturation', 'Perte', 'Autre']),
        select('priority', 'Priorité', ['Normale', 'Haute']), field('description', 'Description')],
      apply(v) {
        disputes.push([v.ref, v.shipment, v.incident, v.priority, 'En attente']);
        disputeDetails.push({by: 'Commissionnaire', at: lfDate(v.created), event: v.description,
          evidence: 'À compléter', action: 'Examiner le signalement', response: 'En attente'});
      },
      prefix: 'LIT', page: 'disputes'
    },
    'Créer un dossier': {
      fields: () => [field('name', 'Nom du dossier')],
      validate: v => [...types, ...folders, 'Tous', 'Contrats', 'Preuves de livraison'].some(
        name => name.toLocaleLowerCase('fr') === v.name.toLocaleLowerCase('fr'))
        || lfR.some(row => row.ref === v.name) ? 'Choisis un autre nom pour ce dossier.' : '',
      apply: v => folders.push(v.name),
      page: 'documents'
    },
    'Importer un document': {
      fields: () => [select('folder', 'Dossier', [...types, ...folders]),
        select('shipment', 'Expédition liée', ['Aucune', ...lfR.map(r => r.ref)]),
        field('file', 'Fichier PDF, JPEG ou PNG (2 Mo maximum)', 'file')],
      apply(v) {
        const row = [v.filename, v.shipment === 'Aucune' ? '—' : v.shipment, lfDate(v.created),
          v.mime === 'application/pdf' ? 'PDF' : v.mime === 'image/png' ? 'PNG' : 'JPEG',
          v.folder, v.url];
        docs.push(row);
        uploaded.set(row, v);
        selectedDocument = docs.length - 1;
      },
      page: 'documents'
    }
  };

  const originalTruckCatalog = truckCatalog;
  truckCatalog = () => [...originalTruckCatalog(), ...customTrucks];
  const originalPreview = documentPreview;
  documentPreview = function (row) {
    const file = uploaded.get(row);
    if (!file) return originalPreview(row);
    const link = '<a class="small-button" download="' + esc(file.filename) + '" href="' + esc(file.url) + '">Télécharger le fichier</a>';
    return file.mime === 'application/pdf' ? '<p>Document PDF importé</p>' + link : originalPreview(row) + link;
  };


  const originalOfferLoad = offerLoad;
  offerLoad = function (index) {
    const record = offerDetails.get(offers[index]?.[0]);
    return record ? {...originalOfferLoad(index), tonnes: record.weight, pallets: record.pallets, goods: record.goods} : originalOfferLoad(index);
  };
  const originalAssignedShipment = lfAssignedShipment;
  lfAssignedShipment = function (offer, bid) {
    const row = originalAssignedShipment(offer, bid);
    const record = offerDetails.get(offer[0]);
    return record ? {...row, ref: offer[0].replace(/^AO-/, 'EXP-AO-'), dispatch: record.date} : row;
  };
  const originalAddAssigned = addAssignedShipment;
  addAssignedShipment = function (offer, bid) {
    if (!offerDetails.has(offer[0])) return originalAddAssigned(offer, bid);
    lfSyncAssignedShipments();
    return shipments.findIndex(row => row[0] === bid.shipment.ref);
  };

  for (const record of read()) operations[record.action]?.apply(record);
  // Hydrate assignments for offers saved in this browser.
  lfSyncAssignedShipments();

  const previousDocuments = documentsPage;
  documentsPage = function () {
    const template = document.createElement('template');
    template.innerHTML = previousDocuments();
    const grid = template.content.querySelector('.folder-grid');
    for (const folder of folders) {
      if (!grid) break;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'card folder' + (folder === activeDocType ? ' folder-active' : '');
      tile.dataset.folder = folder;
      tile.textContent = folder + ' · ' + docs.filter(d => d[4] === folder).length + ' documents';
      grid.append(tile);
    }
    const file = uploaded.get(docs[selectedDocument]);
    if (file) {
      const preview = template.content.querySelector('.doc-view');
      if (preview) {
        preview.querySelectorAll('.card-head [download], .card-head [data-action="Télécharger"], .card-head [data-action="Imprimer"]').forEach(button => button.remove());
      }
    }
    return template.innerHTML;
  };

  const previousBilling = billingPageV2;
  billingPageV2 = function () {
    const html = previousBilling();
    if (activeTab === 'Paiements') {
      const payment = details.get(payments[selectedBill % payments.length]?.[0]);
      if (payment) return html.replace('FAC-2026-098</b>', () => esc(payment.invoice) + '</b>')
        .replace('VIR-ATLAS-2026-712</b>', '—</b>').replace('09 novembre 2026</b>', () => esc(lfDate(payment.date)) + '</b>');
    }
    const record = activeTab.startsWith('Factures') && details.get(invoices[selectedBill % invoices.length]?.[0]);
    if (!record) return html;
    return html.replace('Prestations transport · novembre</span>', () => esc(record.description) + '</span>')
      .replace('09 novembre 2026</b>', () => esc(lfDate(record.created)) + '</b>');
  };

  function control(f) {
    const id = 'operation-' + f.key;
    const attrs = ' id="' + id + '" name="' + f.key + '"' + (f.optional ? '' : ' required');
    let input;
    if (f.type === 'select') {
      input = '<select' + attrs + '>' + f.options.map(value => '<option>' + esc(value) + '</option>').join('') + '</select>';
    } else {
      const bounds = f.step ? ' min="0" max="1000000000" step="' + f.step + '"' : '';
      const file = f.type === 'file' ? ' accept="application/pdf,image/jpeg,image/png"' : '';
      input = '<input type="' + f.type + '"' + attrs + bounds + file + (f.type === 'text' ? ' maxlength="250"' : '') + '>';
    }
    return '<div class="field"><label for="' + id + '">' + esc(f.label) + '</label>' + input + '</div>';
  }

  async function attach(record, file) {
    const mime = file?.type;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(mime)) throw new Error('Choisis un PDF, un JPEG ou un PNG.');
    if (file.size > 2 * 1024 * 1024 || !file.size) throw new Error('Choisis un fichier non vide de 2 Mo maximum.');
    record.mime = mime;
    record.filename = file.name;
    record.url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Le fichier n’a pas pu être lu.'));
      reader.readAsDataURL(file);
    });
  }

  const previousCreate = createFor;
  createFor = function (action) {
    if (!Object.hasOwn(operations, action)) return previousCreate(action);
    const op = operations[action];
    const fields = op.fields();
    modal(action, '<form id="operation-form"><div class="form-grid">' + fields.map(control).join('') +
      '</div><p role="alert" class="operation-error"></p></form>');
    const root = document.querySelector('#modalRoot');
    const form = root.querySelector('form');
    const save = root.querySelector('[data-submit]');
    save.onclick = null;
    save.type = 'submit';
    save.setAttribute('form', form.id);
    form.elements[0].focus();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const error = form.querySelector('.operation-error');
      error.textContent = '';
      const record = {action, created: today(), ref: op.prefix ? reference(op.prefix) : undefined};
      for (const f of fields) {
        const element = form.elements.namedItem(f.key);
        if (f.type === 'file') continue;
        record[f.key] = f.type === 'number' ? element.valueAsNumber : element.value.trim();
        if (!f.optional && record[f.key] === '') {
          error.textContent = f.label + ' est obligatoire.';
          element.focus();
          return;
        }
      }
      const problem = op.validate?.(record);
      if (problem) { error.textContent = problem; return; }

      save.disabled = true;
      try {
        if (action === 'Importer un document') await attach(record, form.elements.namedItem('file').files[0]);
        if (!form.isConnected) return;
        localStorage.setItem(storageKey, JSON.stringify([...read(), record]));
      } catch (failure) {
        error.textContent = failure.name === 'QuotaExceededError' ? 'Espace de stockage du navigateur insuffisant.' : failure.message;
        save.disabled = false;
        return;
      }
      op.apply(record);
      root.innerHTML = '';
      if (page !== op.page) go(op.page);
      activeTab = action === 'Enregistrer un paiement' ? 'Paiements' : '';
      query = '';
      if (op.page === 'documents') {
        activeDocType = action === 'Créer un dossier' ? record.name : 'Tous';
        libraryPage = action === 'Importer un document' ? Math.ceil(docs.length / pageSize) : 1;
        libraryFilter = activeDocType;
        libraryFormat = '';
      }
      if (op.page === 'shipments') {
        lfFilters.search = '';
        lfFilters.status = '';
        lfFilters.client = '';
        lfFilters.carrier = '';
        lfFilters.zone = '';
        lfFilters.page = 1;
      }
      render();
      toast('Enregistré' + (record.ref ? ' · ' + record.ref : ''));
    });
  };

  document.addEventListener('click', event => {
    const button = event.target.closest('#app [data-action], #app [data-lf-create]');
    const action = button?.dataset.action || button?.dataset.lfCreate;
    if (!action || !Object.hasOwn(operations, action)) return;
    event.stopImmediatePropagation();
    createFor(action);
  }, true);
})();