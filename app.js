    // =============================================================
    //  Visor 360 Georreferenciado — Control de Obra Vial
    //  Incluye: mapa, visor 360, KML/KMZ/DXF/XML, hallazgos,
    //  autoplay, elevación, medición 360, comparación, PDF
    // =============================================================

    // =============================
    // 1. Estado global del visor
    // =============================
    const state = {
      photos: [],
      selectedId: null,
      markers: L.layerGroup(),
      viewConeLayer: L.layerGroup(),
      viewHeading: 0,
      importedLayers: L.layerGroup(),
      kmlVectorLayers: L.layerGroup(),
      dxfLayers: L.layerGroup(),
      xmlLayers: L.layerGroup(),
      photoLayerVisible: true,
      importedLayerVisible: true,
      kmzImagesVisible: true,
      kmzImageLayers: L.layerGroup(),
      kmzImageItems: [],
      kmlLabelsVisible: false,
      kmlLabelLayers: L.layerGroup(),
      kmlLabelItems: [],
      pickCoordMode: false,
      pickTempMarker: null,
      measureMode: false,
      measurePoints: [],
      measureSegmentCount: 0,
      measureTotalDistance: 0,
      measureLayer: L.layerGroup(),
      measureTempLine: null,
      measureTempTooltip: null,
      viewer: null,
      importedLayerTotal: 0,
      baseLayer: null,
      records: [],
      reportMode: false,
      reportConfig: { reporter: '', cargo: '', projectName: '', lastType: '', logo1: null, logo2: null },
      customCategories: [],
      loadedLayerFiles: [],
      routeLine: null,
      routeLineVisible: true,
      autoplayActive: false,
      autoplayInterval: null,
      autoplaySpeed: 3000,
      autoplayDirection: 'next',
      elevationVisible: false,
      dualViewActive: false,
      coordinateMode: 'original',
      gpsCorrectionApplied: false,
      gpsCorrectionLastTreatment: 'extrapolate',
      orientationCalibrations: [],
      mapHeadingUp: false,
    };

    const baseMaps = {
      osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 22,
        attribution: '&copy; OpenStreetMap'
      }),
      satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 22,
        attribution: 'Tiles &copy; Esri'
      }),
      googleSatellite: L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        maxZoom: 22,
        attribution: 'Imágenes &copy; Google'
      }),
      topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: '&copy; OpenTopoMap'
      }),
      dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 20,
        attribution: '&copy; CARTO'
      })
    };

    const map = L.map('map', {
      center: [4.5709, -74.2973],
      zoom: 6,
      layers: [baseMaps.googleSatellite],
      doubleClickZoom: false
    });

    map.createPane('photoPane');
    map.getPane('photoPane').style.zIndex = 680;
    map.getPane('photoPane').style.pointerEvents = 'auto';

    state.baseLayer = baseMaps.googleSatellite;
    state.markers.addTo(map);
    state.viewConeLayer.addTo(map);
    state.importedLayers.addLayer(state.kmlVectorLayers);
    state.importedLayers.addLayer(state.dxfLayers);
    state.importedLayers.addLayer(state.xmlLayers);
    state.importedLayers.addTo(map);
    state.kmzImageLayers.addTo(map);
    state.measureLayer.addTo(map);

    // =============================
    // Utilidades UI
    // =============================
    function showToast(message, type = 'info') {
      const toast = document.getElementById('toast');
      toast.textContent = message;
      toast.style.display = 'block';
      toast.style.borderColor = type === 'error' ? 'rgba(208,107,107,.65)' : 'rgba(95,179,164,.45)';
      clearTimeout(showToast.timer);
      showToast.timer = setTimeout(() => toast.style.display = 'none', 4500);
    }

    function updateStats() {
      document.getElementById('photoCount').textContent = state.photos.length;
      document.getElementById('gpsCount').textContent = state.photos.filter(hasCoordinates).length;
      document.getElementById('layerCount').textContent = state.importedLayerTotal;
      const selected = state.photos.find(p => p.id === state.selectedId);
      document.getElementById('selectedName').textContent = selected ? '1' : '-';
    }

    function hasCoordinates(photo) {
      return Number.isFinite(photo?.lat) && Number.isFinite(photo?.lng);
    }

    function createId() {
      if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
      }
      return `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    }

    function fileDate(file) {
      if (!file.lastModified) return 'Sin fecha';
      return new Date(file.lastModified).toLocaleString('es-CO');
    }

    function shortName(name) {
      return name.length > 38 ? name.slice(0, 35) + '...' : name;
    }

    // =============================
    // Carga de fotos 360
    // =============================
    document.getElementById('photoInput').addEventListener('change', async e => {
      await handlePhotos(e.target.files);
      e.target.value = '';
    });
    document.getElementById('folderInput').addEventListener('change', async e => {
      await handlePhotos(e.target.files);
      e.target.value = '';
    });
    document.getElementById('coordModeSelect')?.addEventListener('change', e => {
      setCoordinateMode(e.target.value);
    });
    document.getElementById('searchInput').addEventListener('input', renderPhotoList);
    initFloatingToolsVisibility();
    initAutoHideSidebar();
    document.getElementById('kmlInput').addEventListener('change', async e => {
      const f = e.target.files[0];
      if (f) {
        const buf = await f.arrayBuffer();
        state.loadedLayerFiles.push({ type: 'kml', name: f.name, data: Array.from(new Uint8Array(buf)), mime: f.type });
      }
      await handleKmlKmz(f);
      e.target.value = '';
    });
    document.getElementById('dxfInput').addEventListener('change', async e => {
      const f = e.target.files[0];
      if (f) {
        const text = await f.text();
        state.loadedLayerFiles.push({ type: 'dxf', name: f.name, data: text });
      }
      await handleDxf(f);
      e.target.value = '';
    });
    document.getElementById('xmlInput').addEventListener('change', async e => {
      const f = e.target.files[0];
      if (f) {
        const text = await f.text();
        state.loadedLayerFiles.push({ type: 'xml', name: f.name, data: text });
      }
      await handleCivilXml(f);
      e.target.value = '';
    });

    async function handlePhotos(fileList) {
      const files = Array.from(fileList || []).filter(f => /^image\//.test(f.type));
      if (!files.length) return;

      showToast(`Procesando ${files.length} foto(s). Se intentara leer GPS EXIF automaticamente.`);
      const addedPhotos = [];

      for (const file of files) {
        const id = createId();
        const url = URL.createObjectURL(file);
        let lat = null;
        let lng = null;
        let altitude = null;
        let captureDate = null;

        try {
          const gps = await exifr.gps(file);
          if (gps && typeof gps.latitude === 'number' && typeof gps.longitude === 'number') {
            lat = gps.latitude;
            lng = gps.longitude;
            altitude = gps.altitude || null;
          }

          const meta = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate']);
          captureDate = meta?.DateTimeOriginal || meta?.CreateDate || null;
        } catch (err) {
          console.warn('No se pudo leer EXIF en:', file.name, err);
        }

        addedPhotos.push({
          id,
          file,
          url,
          name: file.webkitRelativePath || file.name,
          lat,
          lng,
          altitude,
          captureDate,
          originalGps: { lat, lng, altitude },
          correctedGps: null,
          gpsCorrectionStatus: 'original',
          loadedAt: new Date(),
          marker: null,
        });
      }

      const correction = await askGpsTimelapseCorrection();
      let photosToAdd = addedPhotos;

      if (correction.apply) {
        photosToAdd = sortPhotosForGpsCorrection(addedPhotos);
        const result = applyGpsTimelapseCorrection(photosToAdd, correction.lastTreatment);
        state.coordinateMode = 'corrected';
        state.gpsCorrectionApplied = true;
        state.gpsCorrectionLastTreatment = correction.lastTreatment;
        applyCoordinateModeToPhotos('corrected', photosToAdd);
        showToast(`Correccion GPS aplicada: ${result.correctedCount} imagen(es) corregida(s). Ultima imagen: ${result.lastMessage}.`);
      } else {
        applyCoordinateModeToPhotos(state.coordinateMode, photosToAdd);
        showToast('Coordenadas originales conservadas.');
      }

      state.photos.push(...photosToAdd);
      updateCoordinateModeControl();
      refreshMarkers();
      renderPhotoList();
      updateStats();
      zoomToPhotoItems(photosToAdd);
    }

    function askGpsTimelapseCorrection() {
      return new Promise(resolve => {
        const backdrop = document.createElement('div');
        backdrop.className = 'gps-correction-dialog-backdrop';
        backdrop.innerHTML = `
          <div class="gps-correction-dialog">
            <h3>Correcci&oacute;n GPS timelapse</h3>
            <p>&iquest;Desea aplicar correcci&oacute;n de coordenadas por desfase GPS en timelapse 0 y veh&iacute;culo en movimiento?</p>
            <label>
              Tratamiento para la &uacute;ltima imagen
              <select id="gpsCorrectionLastTreatment">
                <option value="extrapolate" selected>Extrapolaci&oacute;n lineal</option>
                <option value="keep">Mantener coordenada original y marcar sin correcci&oacute;n</option>
                <option value="exclude">Excluir del ajuste de coordenadas</option>
              </select>
            </label>
            <div class="gps-correction-dialog-actions">
              <button type="button" data-action="keep">No, conservar coordenadas originales</button>
              <button type="button" class="primary" data-action="apply">S&iacute;, aplicar correcci&oacute;n</button>
            </div>
          </div>
        `;

        const close = result => {
          backdrop.remove();
          resolve(result);
        };

        backdrop.querySelector('[data-action="keep"]').addEventListener('click', () => {
          close({ apply: false, lastTreatment: 'extrapolate' });
        });
        backdrop.querySelector('[data-action="apply"]').addEventListener('click', () => {
          const lastTreatment = backdrop.querySelector('#gpsCorrectionLastTreatment').value || 'extrapolate';
          close({ apply: true, lastTreatment });
        });
        backdrop.addEventListener('click', event => {
          if (event.target === backdrop) close({ apply: false, lastTreatment: 'extrapolate' });
        });
        document.body.appendChild(backdrop);
      });
    }

    function sortPhotosForGpsCorrection(photos) {
      const times = photos.map(getCaptureTime);
      const withReliableDates = times.every(Number.isFinite) && new Set(times).size > 1;
      return [...photos].sort((a, b) => {
        if (withReliableDates) return getCaptureTime(a) - getCaptureTime(b);
        return naturalCompare(a.name, b.name);
      });
    }

    function getCaptureTime(photo) {
      const value = photo?.captureDate;
      if (!value) return NaN;
      const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
      return Number.isFinite(time) ? time : NaN;
    }

    function naturalCompare(a, b) {
      return String(a || '').localeCompare(String(b || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    }

    function applyGpsTimelapseCorrection(photos, lastTreatment = 'extrapolate') {
      let correctedCount = 0;
      const hasOriginalGps = photo => Number.isFinite(photo?.originalGps?.lat) && Number.isFinite(photo?.originalGps?.lng);

      photos.forEach((photo, index) => {
        photo.gpsCorrectionStatus = 'sin-correccion';
        photo.correctedGps = null;

        if (index < photos.length - 1) {
          const nextPhoto = photos[index + 1];
          if (hasOriginalGps(nextPhoto)) {
            photo.correctedGps = {
              lat: nextPhoto.originalGps.lat,
              lng: nextPhoto.originalGps.lng,
              altitude: nextPhoto.originalGps.altitude ?? null,
            };
            photo.gpsCorrectionStatus = 'corregida-siguiente';
            correctedCount += 1;
          }
          return;
        }

        const previous = photos[index - 1];
        if (lastTreatment === 'extrapolate' && hasOriginalGps(photo) && hasOriginalGps(previous)) {
          photo.correctedGps = {
            lat: photo.originalGps.lat + (photo.originalGps.lat - previous.originalGps.lat),
            lng: photo.originalGps.lng + (photo.originalGps.lng - previous.originalGps.lng),
            altitude: photo.originalGps.altitude ?? null,
          };
          photo.gpsCorrectionStatus = 'corregida-extrapolada';
          correctedCount += 1;
        } else if (lastTreatment === 'keep' && hasOriginalGps(photo)) {
          photo.correctedGps = {
            lat: photo.originalGps.lat,
            lng: photo.originalGps.lng,
            altitude: photo.originalGps.altitude ?? null,
          };
          photo.gpsCorrectionStatus = 'ultima-original';
        } else if (lastTreatment === 'exclude') {
          photo.gpsCorrectionStatus = 'ultima-excluida';
        }
      });

      return {
        correctedCount,
        lastMessage: describeGpsLastTreatment(lastTreatment),
      };
    }

    function describeGpsLastTreatment(lastTreatment) {
      if (lastTreatment === 'keep') return 'coordenada original conservada y marcada sin correccion';
      if (lastTreatment === 'exclude') return 'excluida del ajuste';
      return 'extrapolacion lineal';
    }

    function applyCoordinateModeToPhotos(mode, photos = state.photos) {
      photos.forEach(photo => {
        const gps = mode === 'corrected' ? photo.correctedGps : photo.originalGps;
        if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
          photo.lat = gps.lat;
          photo.lng = gps.lng;
          photo.altitude = gps.altitude ?? null;
        } else if (mode === 'corrected' && photo.gpsCorrectionStatus === 'ultima-excluida') {
          photo.lat = null;
          photo.lng = null;
          photo.altitude = null;
        } else if (photo.originalGps && Number.isFinite(photo.originalGps.lat) && Number.isFinite(photo.originalGps.lng)) {
          photo.lat = photo.originalGps.lat;
          photo.lng = photo.originalGps.lng;
          photo.altitude = photo.originalGps.altitude ?? null;
        }
      });
    }

    function setCoordinateMode(mode) {
      state.coordinateMode = mode === 'corrected' ? 'corrected' : 'original';
      applyCoordinateModeToPhotos(state.coordinateMode);
      refreshMarkers();
      renderPhotoList();
      updateStats();
      updateCoordinateModeControl();
      const label = state.coordinateMode === 'corrected' ? 'corregidas' : 'originales';
      showToast(`Mostrando coordenadas ${label}.`);
      const active = state.photos.find(p => p.id === state.selectedId);
      if (active && hasCoordinates(active)) map.setView([active.lat, active.lng], Math.max(map.getZoom(), 18));
    }

    function updateCoordinateModeControl() {
      const select = document.getElementById('coordModeSelect');
      if (!select) return;
      select.value = state.coordinateMode;
      select.disabled = !state.photos.some(photo => photo.correctedGps);
      select.title = select.disabled
        ? 'Carga fotos y aplica correccion GPS para activar este selector'
        : 'Alternar coordenadas originales y corregidas';
    }

    function initFloatingToolsVisibility() {
      const tools = document.querySelector('.floating-tools');
      if (!tools) return;
      let timer = null;

      const show = () => {
        clearTimeout(timer);
        tools.classList.add('is-visible');
      };

      const hideLater = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!tools.matches(':hover') && !tools.matches(':focus-within')) {
            tools.classList.remove('is-visible');
          }
        }, 5000);
      };

      tools.addEventListener('mouseenter', show);
      tools.addEventListener('focusin', show);
      tools.addEventListener('mousemove', show);
      tools.addEventListener('mouseleave', hideLater);
      tools.addEventListener('focusout', hideLater);
    }

    function initAutoHideSidebar() {
      const sidebar = document.querySelector('aside');
      if (!sidebar) return;

      const tab = document.createElement('div');
      tab.className = 'sidebar-hover-tab';
      tab.innerHTML = '<span>&#9776;</span>';
      tab.title = 'Mostrar panel lateral';
      document.body.appendChild(tab);

      let timer = null;
      const show = () => {
        clearTimeout(timer);
        document.body.classList.add('sidebar-visible');
        document.body.classList.remove('sidebar-collapsed');
        setTimeout(() => map.invalidateSize(), 280);
      };

      const hideLater = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!sidebar.matches(':hover') && !tab.matches(':hover') && !sidebar.matches(':focus-within')) {
            document.body.classList.add('sidebar-collapsed');
            document.body.classList.remove('sidebar-visible');
            setTimeout(() => map.invalidateSize(), 280);
          }
        }, 5000);
      };

      document.body.classList.add('sidebar-collapsed');
      setTimeout(() => map.invalidateSize(), 280);

      sidebar.addEventListener('mouseenter', show);
      sidebar.addEventListener('focusin', show);
      sidebar.addEventListener('mousemove', show);
      sidebar.addEventListener('mouseleave', hideLater);
      sidebar.addEventListener('focusout', hideLater);
      tab.addEventListener('mouseenter', show);
      tab.addEventListener('mousemove', show);
      tab.addEventListener('mouseleave', hideLater);
    }

    function updateRouteLine() {
      if (state.routeLine) {
        map.removeLayer(state.routeLine);
        state.routeLine = null;
      }
      if (!state.routeLineVisible) return;
      const geoPhotos = state.photos.filter(hasCoordinates);
      if (geoPhotos.length < 2) return;
      const latlngs = geoPhotos.map(p => [p.lat, p.lng]);
      state.routeLine = L.polyline(latlngs, {
        color: '#f59e0b',
        weight: 3,
        opacity: 0.7,
        dashArray: '8, 6',
        interactive: false,
      }).addTo(map);
      state.routeLine.bringToBack();
    }

    function toggleRouteLine() {
      state.routeLineVisible = !state.routeLineVisible;
      updateRouteLine();
      const btn = document.getElementById('routeLineBtn');
      if (btn) btn.classList.toggle('primary', state.routeLineVisible);
      showToast(state.routeLineVisible ? 'Línea de ruta visible.' : 'Línea de ruta oculta.');
    }

    function toggleMapHeadingUp() {
      state.mapHeadingUp = !state.mapHeadingUp;
      updateMapHeadingRotation();
      showToast(state.mapHeadingUp ? 'Planta en modo rumbo arriba.' : 'Planta en modo norte arriba.');
    }

    function getCurrentMapTravelHeading() {
      const photo = state.photos.find(p => p.id === state.selectedId);
      if (photo && hasCoordinates(photo)) {
        return normalizeHeading(getForwardPhotoHeading(photo) + getOrientationOffset(photo));
      }
      return normalizeHeading(state.viewHeading || 0);
    }

    function updateMapHeadingRotation() {
      const mapEl = document.getElementById('map');
      const btn = document.getElementById('headingUpBtn');
      if (!mapEl) return;

      const bearing = state.mapHeadingUp ? -getCurrentMapTravelHeading() : 0;
      mapEl.style.setProperty('--map-bearing', `${bearing.toFixed(1)}deg`);
      document.body.classList.toggle('map-heading-up', state.mapHeadingUp);
      if (btn) btn.classList.toggle('primary', state.mapHeadingUp);
    }

    function refreshMarkers() {
      state.markers.clearLayers();

      state.photos.forEach(photo => {
        if (!hasCoordinates(photo)) return;

        const isActive = photo.id === state.selectedId;
        const marker = L.circleMarker([photo.lat, photo.lng], {
          pane: 'photoPane',
          radius: isActive ? 12 : 8,
          color: isActive ? '#f5e8ff' : '#1f2937',
          fillColor: isActive ? '#d946ef' : '#f2b84b',
          fillOpacity: isActive ? .98 : .88,
          weight: isActive ? 4 : 2.5
        });

        marker.on('click', () => selectPhoto(photo.id));
        photo.marker = marker;
        state.markers.addLayer(marker);
      });
      updateRouteLine();
      bringPhotoLayerToFront();
    }

    function renderPhotoList() {
      const list = document.getElementById('photoList');
      const query = document.getElementById('searchInput').value.toLowerCase().trim();
      list.innerHTML = '';

      const filtered = state.photos.filter(p => p.name.toLowerCase().includes(query));

      if (!filtered.length) {
        list.innerHTML = '<p class="hint">No hay fotos cargadas o no coinciden con la búsqueda.</p>';
        return;
      }

      filtered.forEach(photo => {
        const item = document.createElement('div');
        item.className = 'photo-item' + (photo.id === state.selectedId ? ' active' : '');
        item.onclick = () => selectPhoto(photo.id);
        item.innerHTML = `
          <img class="photo-thumb" src="${photo.url}" alt="Miniatura foto 360" loading="lazy">
          <div class="photo-meta">
            <strong>${escapeHtml(shortName(photo.name))}</strong>
            <small>${hasCoordinates(photo) ? `GPS: ${photo.lat.toFixed(6)}, ${photo.lng.toFixed(6)}` : 'Sin GPS: requiere coordenada manual'}</small>
            <small>${escapeHtml(getPhotoCoordinateModeLabel(photo))}</small>
            <small>Fecha archivo: ${fileDate(photo.file)}</small>
          </div>
        `;
        list.appendChild(item);
      });
    }

    function getPhotoCoordinateModeLabel(photo) {
      if (state.coordinateMode === 'corrected' && photo.correctedGps) {
        if (photo.gpsCorrectionStatus === 'corregida-extrapolada') return 'GPS corregido: ultima extrapolada';
        if (photo.gpsCorrectionStatus === 'ultima-original') return 'GPS original: ultima sin correccion';
        return 'GPS corregido por desfase timelapse';
      }
      if (state.coordinateMode === 'corrected' && photo.gpsCorrectionStatus === 'ultima-excluida') {
        return 'GPS corregido: ultima excluida';
      }
      return 'GPS original';
    }

    function bringPhotoLayerToFront() {
      state.markers.eachLayer(layer => {
        if (typeof layer.bringToFront === 'function') layer.bringToFront();
      });
      state.viewConeLayer.eachLayer(layer => {
        if (typeof layer.bringToFront === 'function') layer.bringToFront();
      });
    }

    function zoomToPhotoItems(photos) {
      const located = (photos || []).filter(hasCoordinates);
      if (!located.length) return;

      if (located.length === 1) {
        map.setView([located[0].lat, located[0].lng], Math.max(map.getZoom(), 18));
        return;
      }

      const bounds = L.latLngBounds(located.map(photo => [photo.lat, photo.lng]));
      if (bounds.isValid()) map.fitBounds(bounds.pad(0.18));
    }

    function selectPhoto(id, options = {}) {
      const photo = state.photos.find(p => p.id === id);
      if (!photo) return;

      state.selectedId = id;
      refreshMarkers();
      renderPhotoList();
      updateStats();
      if (hasCoordinates(photo)) {
        map.setView([photo.lat, photo.lng], Math.max(map.getZoom(), 18));
      }

      openViewer(photo, options);

      const elevPanel = document.getElementById('elevationPanel');
      if (elevPanel && state.elevationVisible) renderElevationProfile(elevPanel);
    }

    function openViewer(photo, options = {}) {
      document.getElementById('viewerEmpty').style.display = 'none';

      const container = document.getElementById('viewer');
      container.innerHTML = '';

      if (state.viewer && typeof state.viewer.destroy === 'function') {
        try { state.viewer.destroy(); } catch (e) { console.warn(e); }
        state.viewer = null;
      }

      const title = document.createElement('div');
      title.className = 'viewer-title';
      title.innerHTML = `<b>Foto 360</b><span>${escapeHtml(photo.name)}</span>`;
      container.appendChild(title);

      const expandBtn = document.createElement('button');
      expandBtn.className = 'viewer-expand-btn';
      expandBtn.type = 'button';
      expandBtn.title = 'Expandir visor 360';
      expandBtn.setAttribute('aria-label', 'Expandir visor 360');
      expandBtn.innerHTML = '<span class="expand-icon"></span>';
      expandBtn.addEventListener('pointerdown', event => event.stopPropagation());
      expandBtn.addEventListener('click', toggleExpandedViewer);
      container.appendChild(expandBtn);

      const nav = document.createElement('div');
      nav.className = 'viewer-nav';
      nav.innerHTML = `
        <button class="street-nav-btn street-nav-next" title="Avanzar según dirección de cámara" aria-label="Avanzar según dirección de cámara">
          <span class="street-nav-disc"><span class="street-nav-arrow">⌃</span></span>
          <span class="street-nav-label">Avanzar</span>
        </button>
        <button class="street-nav-btn street-nav-prev" title="Retroceder según dirección de cámara" aria-label="Retroceder según dirección de cámara">
          <span class="street-nav-disc"><span class="street-nav-arrow">⌄</span></span>
          <span class="street-nav-label">Retroceder</span>
        </button>
      `;
      nav.querySelector('.street-nav-next').addEventListener('click', () => navigateByCameraDirection('advance'));
      nav.querySelector('.street-nav-prev').addEventListener('click', () => navigateByCameraDirection('retreat'));
      nav.addEventListener('pointerdown', event => event.stopPropagation());
      container.appendChild(nav);

      const groundNav = document.createElement('div');
      groundNav.className = 'ground-nav';
      groundNav.innerHTML = `
        <button class="ground-arrow ground-arrow-next" title="Avanzar por la vía" aria-label="Avanzar por la vía" onclick="navigatePhoto('next')">
          <span></span>
        </button>
        <button class="ground-arrow ground-arrow-prev" title="Retroceder por la vía" aria-label="Retroceder por la vía" onclick="navigatePhoto('prev')">
          <span></span>
        </button>
      `;
      groundNav.addEventListener('pointerdown', event => event.stopPropagation());
      groundNav.addEventListener('click', () => {
        const mode = groundNav.dataset.activeMode;
        if (mode === 'next' || mode === 'prev') navigatePhoto(mode, { alignToTravel: true });
      });
      container.appendChild(groundNav);

      const progressLabel = document.createElement('div');
      progressLabel.className = 'progressive-label';
      container.appendChild(progressLabel);

      const compass = document.createElement('div');
      compass.className = 'viewer-compass';
      compass.innerHTML = '<div class="compass-ring"><span>N</span></div>';
      container.appendChild(compass);

      const sideOrientation = document.createElement('div');
      sideOrientation.className = 'side-orientation';
      sideOrientation.innerHTML = `
        <div class="side-orientation-mark side-orientation-left"><span>Izquierda</span></div>
        <div class="side-orientation-mark side-orientation-right"><span>Derecha</span></div>
      `;
      container.appendChild(sideOrientation);

      const stationJump = document.createElement('div');
      stationJump.className = 'station-jump';
      stationJump.innerHTML = `
        <input type="text" placeholder="K1+250" aria-label="Ir a abscisa">
        <button type="button" title="Ir a abscisa">Ir</button>
      `;
      stationJump.addEventListener('pointerdown', event => event.stopPropagation());
      stationJump.querySelector('button').addEventListener('click', () => {
        goToStation(stationJump.querySelector('input').value);
      });
      stationJump.querySelector('input').addEventListener('keydown', event => {
        if (event.key === 'Enter') goToStation(event.currentTarget.value);
      });
      container.appendChild(stationJump);

      const autoplayBar = document.createElement('div');
      autoplayBar.className = 'autoplay-bar';
      autoplayBar.innerHTML = `
        <button class="autoplay-btn" type="button" title="Reproducir recorrido" data-action="toggle">&#9654;</button>
        <input type="range" class="autoplay-speed" min="500" max="8000" step="250" value="${state.autoplaySpeed}" title="Velocidad (ms entre fotos)">
        <span class="autoplay-speed-label">${(state.autoplaySpeed / 1000).toFixed(1)}s</span>
      `;
      autoplayBar.addEventListener('pointerdown', event => event.stopPropagation());
      autoplayBar.querySelector('[data-action="toggle"]').addEventListener('click', () => toggleAutoplay());
      const speedInput = autoplayBar.querySelector('.autoplay-speed');
      const speedLabel = autoplayBar.querySelector('.autoplay-speed-label');
      speedInput.addEventListener('input', () => {
        state.autoplaySpeed = parseInt(speedInput.value);
        speedLabel.textContent = (state.autoplaySpeed / 1000).toFixed(1) + 's';
        if (state.autoplayActive) { stopAutoplay(); startAutoplay(); }
      });
      container.appendChild(autoplayBar);

      const reportBtn = document.createElement('button');
      reportBtn.className = 'viewer-report-btn';
      reportBtn.type = 'button';
      reportBtn.title = 'Registrar hallazgo en la vía';
      reportBtn.innerHTML = '<span class="report-btn-icon">📋</span> Registrar hallazgo <span class="report-badge"></span>';
      reportBtn.addEventListener('pointerdown', event => event.stopPropagation());
      reportBtn.addEventListener('click', () => toggleReportMode(container));
      container.appendChild(reportBtn);

      const recordsBtn = document.createElement('button');
      recordsBtn.className = 'viewer-records-btn';
      recordsBtn.type = 'button';
      recordsBtn.title = 'Ver registros guardados';
      recordsBtn.innerHTML = '<span>📑</span> Registros (<span class="records-count">0</span>)';
      recordsBtn.addEventListener('pointerdown', event => event.stopPropagation());
      recordsBtn.addEventListener('click', () => toggleRecordsPanel());
      container.appendChild(recordsBtn);

      const calibrateBtn = document.createElement('button');
      calibrateBtn.className = 'viewer-calibrate-btn';
      calibrateBtn.type = 'button';
      calibrateBtn.title = 'Usar la vista actual como frente de avance desde esta foto';
      calibrateBtn.innerHTML = '<span>&#9673;</span> Calibrar frente';
      calibrateBtn.addEventListener('pointerdown', event => event.stopPropagation());
      calibrateBtn.addEventListener('click', calibrateCurrentFront);
      container.appendChild(calibrateBtn);

      const resetCalibrationBtn = document.createElement('button');
      resetCalibrationBtn.className = 'viewer-reset-calibration-btn';
      resetCalibrationBtn.type = 'button';
      resetCalibrationBtn.title = 'Restablecer todas las calibraciones de frente';
      resetCalibrationBtn.innerHTML = '<span>&#8634;</span> Restablecer frente';
      resetCalibrationBtn.addEventListener('pointerdown', event => event.stopPropagation());
      resetCalibrationBtn.addEventListener('click', resetOrientationCalibrations);
      container.appendChild(resetCalibrationBtn);

      const reportOverlay = document.createElement('div');
      reportOverlay.className = 'report-overlay';
      container.appendChild(reportOverlay);

      const dualViewBtn = document.createElement('button');
      dualViewBtn.className = 'viewer-dualview-btn';
      dualViewBtn.type = 'button';
      dualViewBtn.title = 'Doble visión: adelante y atrás';
      dualViewBtn.innerHTML = '<span>◫</span> Doble visión';
      dualViewBtn.addEventListener('pointerdown', event => event.stopPropagation());
      dualViewBtn.addEventListener('click', () => toggleDualView());
      container.appendChild(dualViewBtn);

      updateRecordsBadge();

      const width = container.clientWidth || 800;
      const height = container.clientHeight || 400;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(75, width / height, 1, 1100);
      camera.target = new THREE.Vector3(0, 0, 0);

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      container.appendChild(renderer.domElement);

      const geometry = new THREE.SphereGeometry(500, 96, 64);
      geometry.scale(-1, 1, 1);

      let isUserInteracting = false;
      let onPointerDownMouseX = 0;
      let onPointerDownMouseY = 0;
      let lon = Number.isFinite(options.initialYaw) ? options.initialYaw : 0;
      let onPointerDownLon = 0;
      let lat = 0;
      let onPointerDownLat = 0;
      let animationId = null;
      let disposed = false;
      let material = null;
      let mesh = null;
      let lastConeHeading = null;
      const baseHeading = getForwardPhotoHeading(photo);
      const getCalibratedBaseHeading = () => normalizeHeading(baseHeading + getOrientationOffset(photo));
      const nextPhoto = getAdjacentGeoreferencedPhoto(photo, 1);
      const prevPhoto = getAdjacentGeoreferencedPhoto(photo, -1);
      const nextHeading = nextPhoto ? bearingBetweenPhotos(photo, nextPhoto) : null;
      const prevHeading = prevPhoto ? bearingBetweenPhotos(photo, prevPhoto) : null;
      const nextGroundArrow = groundNav.querySelector('.ground-arrow-next');
      const prevGroundArrow = groundNav.querySelector('.ground-arrow-prev');
      let sideOrientationTimer = null;

      const initialViewHeading = normalizeHeading(getCalibratedBaseHeading() + lon);
      updateActiveViewCone(initialViewHeading);
      updateViewerCompass(compass, initialViewHeading);
      updateSideOrientation(sideOrientation, photo, initialViewHeading, baseHeading);

      const loading = document.createElement('div');
      loading.className = 'viewer-loading';
      loading.style.display = 'grid';
      container.appendChild(loading);

      const textureLoader = new THREE.TextureLoader();
      textureLoader.load(
        photo.url,
        texture => {
          if (disposed) return;
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.generateMipmaps = false;

          material = new THREE.MeshBasicMaterial({ map: texture });
          mesh = new THREE.Mesh(geometry, material);
          scene.add(mesh);
          loading.remove();
          playViewerTransitionIn();
          scheduleSideOrientation();
          animate();
        },
        undefined,
        error => {
          console.error(error);
          loading.innerHTML = '<div><h3>No se pudo abrir la fotografía</h3><p>Verifica que el archivo sea JPG/PNG panorámico 360.</p></div>';
          showToast('No se pudo abrir la foto 360. Revisa el formato de imagen.', 'error');
        }
      );

      function onPointerDown(event) {
        isUserInteracting = true;
        hideSideOrientation();
        onPointerDownMouseX = event.clientX;
        onPointerDownMouseY = event.clientY;
        onPointerDownLon = lon;
        onPointerDownLat = lat;
      }

      function onPointerMove(event) {
        if (!isUserInteracting) return;
        hideSideOrientation();
        lon = (onPointerDownMouseX - event.clientX) * 0.12 + onPointerDownLon;
        lat = (event.clientY - onPointerDownMouseY) * 0.12 + onPointerDownLat;
      }

      function onPointerUp() {
        isUserInteracting = false;
        scheduleSideOrientation();
      }

      function onWheel(event) {
        event.preventDefault();
        hideSideOrientation();
        camera.fov += event.deltaY * 0.035;
        camera.fov = Math.max(25, Math.min(105, camera.fov));
        camera.updateProjectionMatrix();
        scheduleSideOrientation();
      }

      function onResize() {
        const w = container.clientWidth || 800;
        const h = container.clientHeight || 400;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }

      function animate() {
        if (disposed) return;
        animationId = requestAnimationFrame(animate);
        lat = Math.max(-85, Math.min(85, lat));
        const phi = THREE.MathUtils.degToRad(90 - lat);
        const theta = THREE.MathUtils.degToRad(lon);
        camera.target.x = 500 * Math.sin(phi) * Math.cos(theta);
        camera.target.y = 500 * Math.cos(phi);
        camera.target.z = 500 * Math.sin(phi) * Math.sin(theta);
        camera.lookAt(camera.target);
        renderer.render(scene, camera);
        const coneHeading = Math.round((normalizeHeading(getCalibratedBaseHeading() + lon)) * 2) / 2;
        if (coneHeading !== lastConeHeading) {
          lastConeHeading = coneHeading;
          updateActiveViewCone(coneHeading);
          const nextVisible = updateGroundArrow(nextGroundArrow, nextHeading, coneHeading, 'next');
          const prevVisible = updateGroundArrow(prevGroundArrow, prevHeading, coneHeading, 'prev');
          groundNav.dataset.activeMode = nextVisible ? 'next' : (prevVisible ? 'prev' : '');
          updateProgressiveLabel(progressLabel, photo, coneHeading, baseHeading);
          updateViewerCompass(compass, coneHeading);
          updateSideOrientation(sideOrientation, photo, coneHeading, baseHeading);
        }
      }

      function hideSideOrientation() {
        clearTimeout(sideOrientationTimer);
        sideOrientation.classList.remove('ready');
      }

      function scheduleSideOrientation() {
        clearTimeout(sideOrientationTimer);
        sideOrientationTimer = setTimeout(() => {
          if (!isUserInteracting) sideOrientation.classList.add('ready');
        }, 850);
      }

      container.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      container.addEventListener('wheel', onWheel, { passive: false });
      window.addEventListener('resize', onResize);

      state.viewer = {
        resize: onResize,
        getViewLon() { return lon; },
        getBaseHeading() { return baseHeading; },
        rotateBy(deltaDegrees) {
          hideSideOrientation();
          lon += deltaDegrees;
          scheduleSideOrientation();
        },
        zoomBy(deltaFov) {
          hideSideOrientation();
          camera.fov += deltaFov;
          camera.fov = Math.max(25, Math.min(105, camera.fov));
          camera.updateProjectionMatrix();
          scheduleSideOrientation();
        },
        isLookingForward() {
          const currentHeading = normalizeHeading(getCalibratedBaseHeading() + lon);
          return Math.abs(signedHeadingDelta(currentHeading, baseHeading)) <= 90;
        },
        destroy() {
          disposed = true;
          if (animationId) cancelAnimationFrame(animationId);
          clearTimeout(sideOrientationTimer);
          container.removeEventListener('pointerdown', onPointerDown);
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          container.removeEventListener('wheel', onWheel);
          window.removeEventListener('resize', onResize);
          if (mesh) scene.remove(mesh);
          if (material?.map) material.map.dispose();
          if (material) material.dispose();
          geometry.dispose();
          renderer.dispose();
          container.innerHTML = '';
        }
      };

    }

    function playViewerTransitionIn() {
      const container = document.getElementById('viewer');
      container.classList.remove('viewer-transition-out');
      container.classList.add('viewer-transition-in');
      clearTimeout(playViewerTransitionIn.timer);
      playViewerTransitionIn.timer = setTimeout(() => {
        container.classList.remove('viewer-transition-in', 'viewer-transition-next', 'viewer-transition-prev');
      }, 620);
    }

    function navigateWithTransition(direction, callback) {
      const container = document.getElementById('viewer');
      const sideOrientation = container.querySelector('.side-orientation');
      if (sideOrientation) sideOrientation.classList.remove('ready');
      container.classList.remove('viewer-transition-next', 'viewer-transition-prev');
      container.classList.add(`viewer-transition-${direction}`, 'viewer-transition-out');
      setTimeout(callback, 440);
    }

    function toggleAutoplay() {
      if (state.autoplayActive) { stopAutoplay(); } else { startAutoplay(); }
    }

    function isViewerLookingForward() {
      if (state.viewer && typeof state.viewer.isLookingForward === 'function') {
        return state.viewer.isLookingForward();
      }
      return true;
    }

    function getPhotoIndex(photo) {
      return state.photos.findIndex(p => p.id === photo?.id);
    }

    function getOrientationCalibrationForPhoto(photo) {
      const idx = getPhotoIndex(photo);
      if (idx < 0 || !state.orientationCalibrations.length) return null;

      let active = null;
      for (const calibration of state.orientationCalibrations) {
        if (calibration.index <= idx && (!active || calibration.index >= active.index)) {
          active = calibration;
        }
      }
      return active;
    }

    function getOrientationOffset(photo) {
      return getOrientationCalibrationForPhoto(photo)?.offset || 0;
    }

    function calibrateCurrentFront() {
      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!photo || !state.viewer || typeof state.viewer.getViewLon !== 'function') {
        showToast('Selecciona una foto 360 antes de calibrar el frente.', 'error');
        return;
      }

      const index = getPhotoIndex(photo);
      if (index < 0) return;

      const offset = signedHeadingDelta(0, state.viewer.getViewLon());
      state.orientationCalibrations = state.orientationCalibrations
        .filter(calibration => calibration.index !== index)
        .concat({
          photoId: photo.id,
          index,
          offset,
          name: photo.name,
          createdAt: new Date().toISOString(),
        })
        .sort((a, b) => a.index - b.index);

      if (typeof scheduleSaveToDB === 'function') scheduleSaveToDB();
      updateMapHeadingRotation();
      showToast(`Frente calibrado desde la foto ${index + 1}. Offset ${Math.round(offset)}°.`);
    }

    function resetOrientationCalibrations() {
      if (!state.orientationCalibrations.length) {
        showToast('No hay calibraciones de frente para restablecer.');
        return;
      }

      state.orientationCalibrations = [];
      updateActiveViewCone(state.viewHeading);
      updateMapHeadingRotation();
      if (typeof scheduleSaveToDB === 'function') scheduleSaveToDB();
      showToast('Calibraciones de frente restablecidas. El visor vuelve a la orientación original.');
    }

    function startAutoplay() {
      if (state.autoplayActive) return;
      if (state.photos.length < 2) { showToast('Se necesitan al menos 2 fotos para el recorrido.', 'error'); return; }

      const forward = isViewerLookingForward();
      state.autoplayActive = true;
      state.autoplayDirection = forward ? 'next' : 'prev';
      updateAutoplayUI();
      showToast(forward ? 'Recorrido hacia adelante.' : 'Recorrido hacia atrás.');

      state.autoplayInterval = setInterval(() => {
        const idx = state.photos.findIndex(p => p.id === state.selectedId);
        if (idx < 0) { stopAutoplay(); return; }
        if (state.autoplayDirection === 'next' && idx >= state.photos.length - 1) { stopAutoplay(); return; }
        if (state.autoplayDirection === 'prev' && idx <= 0) { stopAutoplay(); return; }
        navigatePhoto(state.autoplayDirection, {
          initialYaw: state.autoplayDirection === 'prev' ? 180 : 0
        });
      }, state.autoplaySpeed);
    }

    function stopAutoplay() {
      state.autoplayActive = false;
      if (state.autoplayInterval) { clearInterval(state.autoplayInterval); state.autoplayInterval = null; }
      updateAutoplayUI();
    }

    function updateAutoplayUI() {
      const btn = document.querySelector('.autoplay-btn');
      if (btn) {
        btn.innerHTML = state.autoplayActive ? '&#9646;&#9646;' : '&#9654;';
        btn.title = state.autoplayActive ? 'Pausar recorrido' : 'Reproducir recorrido';
        btn.classList.toggle('active', state.autoplayActive);
      }
    }

    function navigateByCameraDirection(action) {
      const forward = isViewerLookingForward();
      if (action === 'advance') {
        const dir = forward ? 'next' : 'prev';
        navigatePhoto(dir, { initialYaw: forward ? 0 : 180 });
      } else {
        const dir = forward ? 'prev' : 'next';
        navigatePhoto(dir, { initialYaw: forward ? 0 : 180 });
      }
    }

    function navigatePhoto(mode, options = {}) {
      const current = state.photos.find(p => p.id === state.selectedId);
      if (!current) {
        showToast('No hay foto activa para navegar.', 'error');
        return;
      }

      if (mode === 'next' || mode === 'prev') {
        const idx = state.photos.findIndex(p => p.id === current.id);
        if (idx < 0) return;
        const nextIdx = mode === 'next'
          ? (idx + 1) % state.photos.length
          : (idx - 1 + state.photos.length) % state.photos.length;
        const targetPhoto = state.photos[nextIdx];
        const yaw = Number.isFinite(options.initialYaw)
          ? options.initialYaw
          : getInitialYawForTravel(targetPhoto, mode, current);
        navigateWithTransition(mode === 'next' ? 'next' : 'prev', () => {
          selectPhoto(targetPhoto.id, { initialYaw: yaw });
        });
        return;
      }

      if (mode === 'nearest') {
        if (!Number.isFinite(current.lat) || !Number.isFinite(current.lng)) {
          showToast('La foto activa no tiene coordenadas para buscar la más cercana.', 'error');
          return;
        }

        let best = null;
        let bestDistance = Infinity;
        const origin = L.latLng(current.lat, current.lng);

        for (const photo of state.photos) {
          if (photo.id === current.id) continue;
          if (!Number.isFinite(photo.lat) || !Number.isFinite(photo.lng)) continue;
          const d = map.distance(origin, L.latLng(photo.lat, photo.lng));
          if (d < bestDistance) {
            best = photo;
            bestDistance = d;
          }
        }

        if (!best) {
        showToast('No hay otra foto georreferenciada cercana.', 'error');
        return;
      }

        navigateWithTransition('next', () => {
          selectPhoto(best.id);
          showToast(`Foto más cercana: ${bestDistance.toFixed(2)} m`);
        });
      }
    }

    function isTypingTarget(target) {
      if (!target) return false;
      const tag = target.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
    }

    function shouldHandleViewerKeyboard(event) {
      if (event.defaultPrevented) return false;
      if (!state.selectedId || !state.viewer) return false;
      if (document.getElementById('dualViewContainer')) return false;
      if (document.querySelector('.gps-correction-dialog-backdrop, .clear-dialog-backdrop, .record-dialog-backdrop, .records-panel.open')) return false;
      if (isTypingTarget(event.target)) return false;
      return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', '+', '=', '-', '_', 'PageUp', 'PageDown'].includes(event.key);
    }

    function handleViewerKeyboard(event) {
      if (!shouldHandleViewerKeyboard(event)) return;
      event.preventDefault();

      if (event.key === 'ArrowUp') {
        navigatePhoto(isViewerLookingForward() ? 'next' : 'prev', { initialYaw: state.viewer.getViewLon() });
      } else if (event.key === 'ArrowDown') {
        navigatePhoto(isViewerLookingForward() ? 'prev' : 'next', { initialYaw: state.viewer.getViewLon() });
      } else if (event.key === 'ArrowLeft') {
        state.viewer.rotateBy(-45);
      } else if (event.key === 'ArrowRight') {
        state.viewer.rotateBy(45);
      } else if (event.key === '+' || event.key === '=' || event.key === 'PageUp') {
        state.viewer.zoomBy(-8);
      } else if (event.key === '-' || event.key === '_' || event.key === 'PageDown') {
        state.viewer.zoomBy(8);
      }
    }

    window.addEventListener('keydown', handleViewerKeyboard);

    function assignManualCoord() {
      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!photo) {
        showToast('Primero selecciona una foto para asignarle coordenadas.', 'error');
        return;
      }

      const lat = parseFloat(document.getElementById('manualLat').value.replace(',', '.'));
      const lng = parseFloat(document.getElementById('manualLng').value.replace(',', '.'));

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        showToast('Coordenadas inválidas. Revisa latitud y longitud.', 'error');
        return;
      }

      setPhotoCoordinate(photo, lat, lng, true);
      showToast('Coordenada escrita asignada correctamente a la foto activa.');
    }

    function setPhotoCoordinate(photo, lat, lng, centerMap = false) {
      photo.lat = lat;
      photo.lng = lng;
      const target = state.coordinateMode === 'corrected' ? 'correctedGps' : 'originalGps';
      photo[target] = {
        ...(photo[target] || {}),
        lat,
        lng,
        altitude: photo.altitude ?? null,
      };
      document.getElementById('manualLat').value = lat.toFixed(7);
      document.getElementById('manualLng').value = lng.toFixed(7);
      refreshMarkers();
      updateActiveViewCone(state.viewHeading);
      renderPhotoList();
      updateStats();
      if (centerMap) map.setView([lat, lng], Math.max(map.getZoom(), 18));
    }

    function togglePickCoordMode() {
      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!photo) {
        showToast('Primero selecciona una foto en la lista o en el mapa.', 'error');
        return;
      }

      state.pickCoordMode = !state.pickCoordMode;
      const btn = document.getElementById('pickCoordBtn');

      if (state.pickCoordMode) {
        btn.textContent = '✅ Modo activo: haz clic en el mapa';
        btn.classList.add('primary');
        map.getContainer().style.cursor = 'crosshair';
        showToast('Haz clic en el mapa para asignar la coordenada a la foto activa.');
      } else {
        btn.textContent = '📍 Asignar con clic en el mapa';
        btn.classList.remove('primary');
        map.getContainer().style.cursor = '';
      }
    }

    async function saveActivePhotoWithGps() {
      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!photo) {
        showToast('Primero selecciona una foto para guardar la coordenada.', 'error');
        return;
      }

      if (!hasCoordinates(photo)) {
        showToast('La foto activa no tiene coordenadas asignadas.', 'error');
        return;
      }

      const isJpeg = /\.jpe?g$/i.test(photo.file.name) || photo.file.type === 'image/jpeg';
      if (!isJpeg) {
        showToast('La escritura EXIF está disponible para JPG/JPEG. Para PNG usa la exportación GeoJSON.', 'error');
        return;
      }

      try {
        const dataUrl = await fileToDataUrl(photo.file);
        const gpsIfd = buildGpsIfd(photo.lat, photo.lng, photo.altitude);

        let zeroth = {};
        let exif = {};
        let gps = gpsIfd;

        try {
          const existing = piexif.load(dataUrl);
          zeroth = existing['0th'] || {};
          exif = existing['Exif'] || {};
          gps = Object.assign({}, existing['GPS'] || {}, gpsIfd);
        } catch (e) {
          console.warn('La imagen no tenía EXIF válido o no se pudo leer. Se creará GPS EXIF nuevo.', e);
        }

        const exifObj = { '0th': zeroth, 'Exif': exif, 'GPS': gps };
        const exifBytes = piexif.dump(exifObj);
        const newDataUrl = piexif.insert(exifBytes, dataUrl);

        const base = photo.file.name.replace(/\.jpe?g$/i, '');
        downloadDataUrl(newDataUrl, `${base}_GPS.jpg`);
        showToast('Se generó una copia JPG con la coordenada GPS en el EXIF.');
      } catch (err) {
        console.error(err);
        showToast(`No se pudo guardar la copia con GPS EXIF: ${err.message}`, 'error');
      }
    }

    function deleteActivePhoto() {
      const index = state.photos.findIndex(p => p.id === state.selectedId);
      if (index < 0) {
        showToast('No hay foto activa para eliminar.', 'error');
        return;
      }

      const photo = state.photos[index];
      if (!confirm(`¿Eliminar la foto activa?\n\n${photo.name}`)) return;

      URL.revokeObjectURL(photo.url);
      state.photos.splice(index, 1);

      const nextPhoto = state.photos[index] || state.photos[index - 1] || null;
      state.selectedId = nextPhoto ? nextPhoto.id : null;

      if (state.viewer && typeof state.viewer.destroy === 'function') {
        try { state.viewer.destroy(); } catch (e) { console.warn(e); }
        state.viewer = null;
      }

      document.body.classList.remove('viewer-expanded');
      document.getElementById('viewer').innerHTML = '';
      document.getElementById('viewerEmpty').style.display = nextPhoto ? 'none' : 'grid';

      refreshMarkers();
      updateActiveViewCone(state.viewHeading);
      renderPhotoList();
      updateStats();

      if (nextPhoto) {
        openViewer(nextPhoto);
        if (hasCoordinates(nextPhoto)) map.setView([nextPhoto.lat, nextPhoto.lng], Math.max(map.getZoom(), 18));
      }

      showToast('Foto activa eliminada del proyecto.');
    }

    function fileToDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    function downloadDataUrl(dataUrl, filename) {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }

    function buildGpsIfd(lat, lng, altitude = null) {
      const gps = {};
      gps[piexif.GPSIFD.GPSLatitudeRef] = lat >= 0 ? 'N' : 'S';
      gps[piexif.GPSIFD.GPSLatitude] = decimalToDmsRational(Math.abs(lat));
      gps[piexif.GPSIFD.GPSLongitudeRef] = lng >= 0 ? 'E' : 'W';
      gps[piexif.GPSIFD.GPSLongitude] = decimalToDmsRational(Math.abs(lng));
      gps[piexif.GPSIFD.GPSMapDatum] = 'WGS-84';

      if (altitude !== null && Number.isFinite(Number(altitude))) {
        const alt = Number(altitude);
        gps[piexif.GPSIFD.GPSAltitudeRef] = alt < 0 ? 1 : 0;
        gps[piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(alt) * 100), 100];
      }

      return gps;
    }

    function decimalToDmsRational(decimal) {
      const deg = Math.floor(decimal);
      const minFloat = (decimal - deg) * 60;
      const min = Math.floor(minFloat);
      const sec = (minFloat - min) * 60;
      return [
        [deg, 1],
        [min, 1],
        [Math.round(sec * 1000000), 1000000]
      ];
    }

    map.on('click', e => {
      if (state.measureMode) {
        addMeasurePoint(e.latlng);
        return;
      }

      if (!state.pickCoordMode) return;

      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!photo) {
        showToast('No hay foto activa para asignar coordenada.', 'error');
        return;
      }

      const lat = e.latlng.lat;
      const lng = e.latlng.lng;
      setPhotoCoordinate(photo, lat, lng, false);

      if (state.pickTempMarker) map.removeLayer(state.pickTempMarker);
      state.pickTempMarker = L.circleMarker([lat, lng], {
        radius: 11,
        color: '#7fb7e8',
        fillColor: '#7fb7e8',
        fillOpacity: .25,
        weight: 3
      }).addTo(map);

      state.pickCoordMode = false;
      const btn = document.getElementById('pickCoordBtn');
      btn.textContent = '📍 Asignar con clic en el mapa';
      btn.classList.remove('primary');
      map.getContainer().style.cursor = '';

      showToast(`Coordenada asignada desde mapa: ${lat.toFixed(7)}, ${lng.toFixed(7)}`);
    });

    function toggleMeasureMode() {
      state.measureMode = !state.measureMode;
      const btn = document.getElementById('measureBtn');

      if (state.measureMode) {
        state.pickCoordMode = false;
        const pickBtn = document.getElementById('pickCoordBtn');
        if (pickBtn) {
          pickBtn.textContent = '📍 Asignar con clic en el mapa';
          pickBtn.classList.remove('primary');
        }

        clearMeasure(false);
        btn.classList.add('primary');
        btn.textContent = '✅ Midiendo consecutivo';
        map.getContainer().style.cursor = 'crosshair';
        showToast('Medición consecutiva activa: clic en el primer punto, mueve el mouse para ver la medida dinámica y sigue dando clic para agregar tramos. Usa doble clic para finalizar.');
      } else {
        finishConsecutiveMeasure();
      }
    }

    function addMeasurePoint(latlng) {
      if (!state.measureMode) return;

      state.measurePoints.push(latlng);

      const pointNumber = state.measurePoints.length;
      L.circleMarker(latlng, {
        radius: 6,
        color: '#d946ef',
        fillColor: '#d946ef',
        fillOpacity: .95,
        weight: 2
      }).bindTooltip(`P${pointNumber}`, {
        permanent: true,
        direction: 'right',
        offset: [8, 0],
        className: 'measure-point-label'
      }).addTo(state.measureLayer);

      if (state.measurePoints.length === 1) {
        showToast('Punto 1 seleccionado. Mueve el mouse para ver la distancia dinámica al punto 2.');
        return;
      }

      const a = state.measurePoints[state.measurePoints.length - 2];
      const b = state.measurePoints[state.measurePoints.length - 1];
      const segmentDistance = map.distance(a, b);
      state.measureSegmentCount += 1;
      state.measureTotalDistance += segmentDistance;

      drawFixedSegment(a, b, state.measureSegmentCount, segmentDistance, state.measureTotalDistance);
      clearTempMeasure();

      showToast(`Tramo ${state.measureSegmentCount}: ${segmentDistance.toFixed(2)} m | Acumulado: ${state.measureTotalDistance.toFixed(2)} m. Mueve el mouse para el siguiente tramo.`);
    }

    map.on('mousemove', e => {
      if (!state.measureMode || state.measurePoints.length < 1) return;

      const start = state.measurePoints[state.measurePoints.length - 1];
      const end = e.latlng;
      const distanceM = map.distance(start, end);
      const distanceKm = distanceM / 1000;
      const projectedTotal = state.measureTotalDistance + distanceM;
      const mid = L.latLng((start.lat + end.lat) / 2, (start.lng + end.lng) / 2);
      const nextSegment = state.measureSegmentCount + 1;
      const nextPoint = state.measurePoints.length + 1;

      clearTempMeasure();

      state.measureTempLine = L.polyline([start, end], {
        color: '#f6c453',
        weight: 3,
        opacity: .75,
        dashArray: '6, 8'
      }).addTo(state.measureLayer);

      state.measureTempTooltip = L.tooltip({
        permanent: true,
        direction: 'top',
        offset: [0, -8],
        className: 'measure-tooltip'
      })
        .setLatLng(mid)
        .setContent(`
          <b>Tramo ${nextSegment} dinámico</b><br>
          P${state.measurePoints.length} → P${nextPoint}<br>
          ${distanceM.toFixed(2)} m / ${distanceKm.toFixed(3)} km<br>
          Acum. proyectado: ${(projectedTotal / 1000).toFixed(3)} km
        `)
        .addTo(state.measureLayer);
    });

    function drawFixedSegment(a, b, segmentNumber, distanceM, totalDistanceM) {
      const distanceKm = distanceM / 1000;
      const totalKm = totalDistanceM / 1000;
      const mid = L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);

      L.polyline([a, b], {
        color: '#f6c453',
        weight: 4,
        opacity: .95,
        dashArray: '8, 8'
      }).addTo(state.measureLayer);

      L.tooltip({
        permanent: true,
        direction: 'top',
        offset: [0, -8],
        className: 'measure-tooltip-final'
      })
        .setLatLng(mid)
        .setContent(`
          <b>Tramo ${segmentNumber}</b><br>
          ${distanceM.toFixed(2)} m / ${distanceKm.toFixed(3)} km<br>
          Acum.: ${totalKm.toFixed(3)} km
        `)
        .addTo(state.measureLayer);
    }

    function clearTempMeasure() {
      if (state.measureTempLine) {
        state.measureLayer.removeLayer(state.measureTempLine);
        state.measureTempLine = null;
      }

      if (state.measureTempTooltip) {
        state.measureLayer.removeLayer(state.measureTempTooltip);
        state.measureTempTooltip = null;
      }
    }

    function finishConsecutiveMeasure() {
      clearTempMeasure();
      state.measureMode = false;
      const btn = document.getElementById('measureBtn');
      btn.classList.remove('primary');
      btn.textContent = '📏 Medir';
      map.getContainer().style.cursor = '';

      if (state.measureSegmentCount > 0) {
        const totalM = state.measureTotalDistance;
        const totalKm = totalM / 1000;
        const lastPoint = state.measurePoints[state.measurePoints.length - 1];

        L.popup({
          closeButton: true,
          autoClose: false,
          closeOnClick: false,
          className: 'measure-result-popup'
        })
          .setLatLng(lastPoint)
          .setContent(`
            <div style="min-width:210px">
              <b>Resultado de medición</b><br>
              <small>Tramos medidos: ${state.measureSegmentCount}</small><br>
              <small>Longitud total:</small><br>
              <b style="font-size:16px;color:#f6c453">${totalM.toFixed(2)} m</b><br>
              <b style="font-size:14px;color:#f6c453">${totalKm.toFixed(3)} km</b><br>
              <button class="popup-btn" onclick="clearMeasure(true)">Limpiar medición</button>
            </div>
          `)
          .openOn(map);

        showToast(`Medición finalizada. Total: ${totalM.toFixed(2)} m / ${totalKm.toFixed(3)} km`);
      } else {
        showToast('Medición finalizada sin longitud calculada.');
      }
    }

    map.on('dblclick', e => {
      if (!state.measureMode) return;
      L.DomEvent.stop(e);
      finishConsecutiveMeasure();
    });

    function clearMeasure(showMessage = true) {
      state.measurePoints = [];
      state.measureSegmentCount = 0;
      state.measureTotalDistance = 0;
      state.measureTempLine = null;
      state.measureTempTooltip = null;
      state.measureLayer.clearLayers();
      map.closePopup();
      if (showMessage) showToast('Medición limpiada.');
    }

    // =============================
    // KML / KMZ
    // =============================
    async function handleKmlKmz(file){
  if(!file)return;
  try{
    let kmlText='';
    let zip=null;
    const ext=file.name.split('.').pop().toLowerCase();

    if(ext==='kml'){
      kmlText=await file.text();
    }else{
      zip=await JSZip.loadAsync(file);
      const kmlName=Object.keys(zip.files).find(n=>n.toLowerCase().endsWith('.kml'));
      if(!kmlName)throw new Error('El KMZ no contiene archivo KML.');
      kmlText=await zip.files[kmlName].async('text');
    }

    const xml=new DOMParser().parseFromString(kmlText,'text/xml');
    if(xml.querySelector('parsererror'))throw new Error('KML no válido.');

    let importedCount=0;
    let labelCount=0;

    const overlays=xml.querySelectorAll('GroundOverlay');
    const importedBounds = [];
    let vectorLayer = null;

    // 1) Etiquetas y vectores KML/KMZ
    const gj=toGeoJSON.kml(xml);
    if(gj.features&&gj.features.length){
      vectorLayer=L.geoJSON(gj,{
        style:{color:'#7fb7e8',weight:4,opacity:.86,fillOpacity:.1},
        pointToLayer:(f,ll)=>L.circleMarker(ll,{radius:5,color:'#7fb7e8',fillColor:'#7fb7e8',fillOpacity:.8}),
        onEachFeature:(f,l)=>{
          const name=getKmlFeatureLabelText(f.properties);
          if(name){
            l.bindPopup('<b>'+escapeHtml(name)+'</b><br><small>KML/KMZ</small>');
            l.bindTooltip(escapeHtml(name), {
              sticky: true,
              direction: 'top',
              className: 'kml-hover-label'
            });
            const labelPoint=getKmlFeatureCenter(f,l);
            if(labelPoint){
              addKmlLabel(labelPoint,name);
              addKmlLabelItem(labelPoint,name);
              labelCount++;
            }
          }
        }
      });

      // Si el KMZ trae GroundOverlay, no dibujamos los vectores para evitar la grilla azul,
      // pero sí usamos sus nombres para crear etiquetas.
      if(overlays.length===0){
        state.kmlVectorLayers.addLayer(vectorLayer);
        importedBounds.push(vectorLayer);
        importedCount++;
      }
    }

    // 2) Imágenes GroundOverlay dentro del KMZ/KML
    for(const overlay of overlays){
      const nameNode=overlay.querySelector('name');
      const hrefNode=overlay.querySelector('Icon href, href');
      const box=overlay.querySelector('LatLonBox');

      if(!hrefNode||!box)continue;

      const href=hrefNode.textContent.trim();
      const north=parseFloat(box.querySelector('north')?.textContent);
      const south=parseFloat(box.querySelector('south')?.textContent);
      const east=parseFloat(box.querySelector('east')?.textContent);
      const west=parseFloat(box.querySelector('west')?.textContent);
      const rotation=parseFloat(box.querySelector('rotation')?.textContent||'0');

      if(!Number.isFinite(north)||!Number.isFinite(south)||!Number.isFinite(east)||!Number.isFinite(west))continue;

      let imageUrl=null;

      if(zip){
        const normalizedHref=href.replace(/^\.\//,'');
        let imageName=Object.keys(zip.files).find(n=>n===normalizedHref||n.endsWith('/'+normalizedHref)||n.toLowerCase()===normalizedHref.toLowerCase());
        if(!imageName){
          const base=normalizedHref.split('/').pop().toLowerCase();
          imageName=Object.keys(zip.files).find(n=>n.toLowerCase().endsWith('/'+base)||n.toLowerCase()===base);
        }
        if(!imageName)continue;
        const blob=await zip.files[imageName].async('blob');
        imageUrl=URL.createObjectURL(blob);
      }else{
        imageUrl=href;
      }

      const bounds=[[south,west],[north,east]];
      const overlayName=nameNode&&nameNode.textContent.trim()?nameNode.textContent.trim():'Imagen KMZ';
      const imgBounds=L.latLngBounds(bounds);
      state.kmzImageItems.push({
        url:imageUrl,
        bounds:imgBounds,
        name:overlayName,
        rotation:rotation,
        layer:null
      });
      importedBounds.push(imgBounds);
      importedCount++;

      // No se crean etiquetas para imágenes GroundOverlay del KMZ,
      // porque en ortofotos mosaico genera cientos de etiquetas repetidas.
      // Las etiquetas quedan reservadas para puntos, líneas, rutas o polígonos del KML.
    }

    if(!importedCount && !labelCount){
      showToast('El KML/KMZ se leyó, pero no se encontraron vectores, etiquetas ni imágenes GroundOverlay compatibles.','error');
      return;
    }

    state.importedLayerTotal+=importedCount;
    refreshVisibleKmzImages();
    zoomToImportedContent(importedBounds);
    bringPhotoLayerToFront();
    updateStats();
    showToast('KML/KMZ importado. Capas: '+importedCount+' | Etiquetas vectoriales: '+labelCount+'.');
  }catch(err){
    console.error(err);
    showToast('No se pudo importar KML/KMZ: '+err.message,'error');
  }
}

function getKmlFeatureCenter(feature,layer){
  try{
    if(feature.geometry&&feature.geometry.type==='Point'){
      const c=feature.geometry.coordinates;
      return L.latLng(c[1],c[0]);
    }
    if(layer.getBounds&&layer.getBounds().isValid())return layer.getBounds().getCenter();
    if(layer.getLatLng)return layer.getLatLng();
  }catch(e){console.warn('No se pudo calcular centro de etiqueta KML:',e)}
  return null;
}

function addKmlLabel(latlng,name){
  if(!latlng||!name)return;
  const label=L.marker(latlng,{
    interactive:false,
    icon:L.divIcon({
      className:'kml-label',
      html:'<span>'+escapeHtml(name)+'</span>',
      iconSize:null
    })
  });
  state.kmlLabelLayers.addLayer(label);
}

function addKmlLabelItem(latlng, name) {
  if (!latlng || !name) return;
  const ll = L.latLng(latlng);
  if (!Number.isFinite(ll.lat) || !Number.isFinite(ll.lng)) return;
  state.kmlLabelItems.push({ lat: ll.lat, lng: ll.lng, name, station: parseStationMeters(name) });
}

function getKmlFeatureLabelText(properties = {}) {
  const values = Object.values(properties || {})
    .filter(value => value !== null && value !== undefined)
    .map(value => String(value).trim())
    .filter(Boolean);

  const named = String(properties?.name || '').trim();
  if (named && parseStationMeters(named) !== null) return named;

  const stationValue = values.find(value => parseStationMeters(value) !== null);
  if (stationValue) return stationValue;

  return named || '';
}

async function handleDxf(file) {
      if (!file) return;

      try {
        const text = await file.text();
        const parser = new DxfParser();
        const dxf = parser.parseSync(text);
        const group = L.layerGroup();
        let count = 0;

        (dxf.entities || []).forEach(entity => {
          if (entity.type === 'LINE') {
            const pts = entity.vertices || [entity.start, entity.end].filter(Boolean);
            if (pts.length >= 2) {
              const latlngs = pts.map(p => [p.y, p.x]);
              group.addLayer(L.polyline(latlngs, { color: '#c6a15b', weight: 3, opacity: .82 }));
              count++;
            }
          }

          if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE') {
            const pts = entity.vertices || [];
            if (pts.length >= 2) {
              const latlngs = pts.map(p => [p.y, p.x]);
              group.addLayer(L.polyline(latlngs, { color: '#c6a15b', weight: 3, opacity: .82 }));
              count++;
            }
          }

          if (entity.type === 'CIRCLE' && entity.center) {
            group.addLayer(L.circle([entity.center.y, entity.center.x], {
              radius: entity.radius || 1,
              color: '#c6a15b',
              fillOpacity: 0
            }));
            count++;
          }

          if (entity.type === 'POINT' && entity.position) {
            group.addLayer(L.circleMarker([entity.position.y, entity.position.x], {
              radius: 4,
              color: '#c6a15b',
              fillColor: '#c6a15b',
              fillOpacity: .9
            }));
            count++;
          }
        });

        if (!count) {
          showToast('El DXF se leyó, pero no se encontraron entidades LINE, POLYLINE, LWPOLYLINE, CIRCLE o POINT compatibles.', 'error');
          return;
        }

        state.dxfLayers.addLayer(group);
        state.importedLayerTotal += 1;
        updateStats();
        zoomToImportedContent([group]);
        bringPhotoLayerToFront();
        showToast(`DXF importado. Entidades dibujadas: ${count}.`);
      } catch (err) {
        console.error(err);
        showToast(`No se pudo importar el DXF: ${err.message}`, 'error');
      }
    }

    // =============================
    // XML Civil 3D / LandXML
    // Lee puntos CgPoint, alineamientos, PntList2D/PntList3D y superficies TIN.
    // Para coincidir con el mapa base, el XML debe estar en WGS84 lon/lat
    // o haber sido transformado previamente desde Civil 3D.
    // =============================
    async function handleCivilXml(file) {
      if (!file) return;

      try {
        const text = await file.text();
        const xml = new DOMParser().parseFromString(text, 'text/xml');
        if (xml.querySelector('parsererror')) throw new Error('XML no válido.');

        const group = L.layerGroup();
        let count = 0;

        xml.querySelectorAll('CgPoint').forEach(pt => {
          const nums = readNumbers(pt.textContent);
          if (nums.length < 2) return;
          const ll = toLatLng(nums[0], nums[1]);
          if (!ll) return;
          const name = pt.getAttribute('name') || pt.getAttribute('oID') || 'Punto Civil 3D';
          group.addLayer(L.circleMarker(ll, {
            radius: 4,
            color: '#9b8ab7',
            fillColor: '#9b8ab7',
            fillOpacity: .9,
            weight: 1
          }).bindPopup(`<b>${escapeHtml(name)}</b><br><small>XML Civil 3D / LandXML</small>`));
          count++;
        });

        xml.querySelectorAll('Alignment').forEach(alignment => {
          const name = alignment.getAttribute('name') || 'Alineamiento Civil 3D';
          const latlngs = [];

          alignment.querySelectorAll('Line').forEach(line => {
            const start = readNumbers(line.querySelector('Start')?.textContent);
            const end = readNumbers(line.querySelector('End')?.textContent);
            const a = start.length >= 2 ? toLatLng(start[0], start[1]) : null;
            const b = end.length >= 2 ? toLatLng(end[0], end[1]) : null;
            if (a) latlngs.push(a);
            if (b) latlngs.push(b);
          });

          alignment.querySelectorAll('Curve, Spiral').forEach(seg => {
            const start = readNumbers(seg.querySelector('Start')?.textContent);
            const end = readNumbers(seg.querySelector('End')?.textContent);
            const a = start.length >= 2 ? toLatLng(start[0], start[1]) : null;
            const b = end.length >= 2 ? toLatLng(end[0], end[1]) : null;
            if (a) latlngs.push(a);
            if (b) latlngs.push(b);
          });

          if (latlngs.length >= 2) {
            group.addLayer(L.polyline(latlngs, {
              color: '#d06b6b',
              weight: 4,
              opacity: .95
            }).bindPopup(`<b>${escapeHtml(name)}</b><br><small>Alineamiento XML Civil 3D</small>`));
            count++;
          }
        });

        xml.querySelectorAll('PntList2D, PntList3D').forEach(list => {
          const nums = readNumbers(list.textContent);
          const step = list.tagName.toLowerCase().includes('3d') ? 3 : 2;
          const latlngs = [];

          for (let i = 0; i + 1 < nums.length; i += step) {
            const ll = toLatLng(nums[i], nums[i + 1]);
            if (ll) latlngs.push(ll);
          }

          if (latlngs.length >= 2) {
            group.addLayer(L.polyline(latlngs, {
              color: '#5aaeb7',
              weight: 3,
              opacity: .85
            }).bindPopup('<b>Geometría XML / LandXML</b><br><small>Polilínea importada</small>'));
            count++;
          }
        });

        xml.querySelectorAll('Surface').forEach(surface => {
          const pMap = new Map();
          surface.querySelectorAll('Pnts P').forEach(p => {
            const id = p.getAttribute('id');
            const nums = readNumbers(p.textContent);
            const ll = nums.length >= 2 ? toLatLng(nums[0], nums[1]) : null;
            if (id && ll) pMap.set(id, ll);
          });

          surface.querySelectorAll('Faces F').forEach(face => {
            const ids = String(face.textContent || '').trim().split(/\s+/);
            const tri = ids.slice(0, 3).map(id => pMap.get(id)).filter(Boolean);
            if (tri.length === 3) {
              group.addLayer(L.polygon(tri, {
                color: '#a8b9ff',
                weight: 1,
                opacity: .45,
                fillColor: '#a8b9ff',
                fillOpacity: .08
              }).bindPopup('<b>Superficie TIN LandXML</b><br><small>Triángulo de superficie</small>'));
              count++;
            }
          });
        });

        if (!count) {
          showToast('El XML se leyó, pero no encontró puntos, alineamientos, polilíneas o superficies compatibles.', 'error');
          return;
        }

        state.xmlLayers.addLayer(group);
        state.importedLayerTotal += 1;
        updateStats();
        zoomToImportedContent([group]);
        bringPhotoLayerToFront();
        showToast(`XML Civil 3D / LandXML importado. Elementos dibujados: ${count}.`);
      } catch (err) {
        console.error(err);
        showToast(`No se pudo importar el XML Civil 3D / LandXML: ${err.message}`, 'error');
      }
    }

    function readNumbers(text) {
      return String(text || '')
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter(Number.isFinite);
    }

    function toLatLng(a, b) {
      // LandXML suele exportar norte, este. Para WGS84 se interpreta como lat, lng.
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return [a, b];
      if (Math.abs(a) <= 180 && Math.abs(b) <= 90) return [b, a];
      return null;
    }

    function getForwardPhotoHeading(photo) {
      if (!hasCoordinates(photo)) return state.viewHeading || 0;

      const nextPhoto = getAdjacentGeoreferencedPhoto(photo, 1);
      if (nextPhoto) return bearingBetweenPhotos(photo, nextPhoto);

      const prevPhoto = getAdjacentGeoreferencedPhoto(photo, -1);
      if (prevPhoto) return bearingBetweenPhotos(prevPhoto, photo);

      return state.viewHeading || 0;
    }

    function getInitialYawForTravel(photo, direction, fromPhoto = null) {
      const baseHeading = getForwardPhotoHeading(photo);
      const calibratedBaseHeading = normalizeHeading(baseHeading + getOrientationOffset(photo));
      const step = direction === 'prev' ? -1 : 1;
      const travelPhoto = getAdjacentGeoreferencedPhoto(photo, step);
      let travelHeading = null;

      if (travelPhoto) {
        travelHeading = bearingBetweenPhotos(photo, travelPhoto);
      } else if (fromPhoto && hasCoordinates(photo) && hasCoordinates(fromPhoto)) {
        travelHeading = bearingBetweenPhotos(fromPhoto, photo);
      }

      if (!Number.isFinite(travelHeading)) {
        travelHeading = direction === 'prev'
          ? normalizeHeading(baseHeading + 180)
          : baseHeading;
      }

      return signedHeadingDelta(travelHeading, calibratedBaseHeading);
    }

    function getAdjacentGeoreferencedPhoto(photo, direction) {
      const idx = state.photos.findIndex(p => p.id === photo.id);
      if (idx < 0) return null;

      for (let i = idx + direction; i >= 0 && i < state.photos.length; i += direction) {
        if (hasCoordinates(state.photos[i])) return state.photos[i];
      }

      return null;
    }

    function bearingBetweenPhotos(fromPhoto, toPhoto) {
      const lat1 = fromPhoto.lat * Math.PI / 180;
      const lat2 = toPhoto.lat * Math.PI / 180;
      const dLng = (toPhoto.lng - fromPhoto.lng) * Math.PI / 180;
      const y = Math.sin(dLng) * Math.cos(lat2);
      const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
      return normalizeHeading(Math.atan2(y, x) * 180 / Math.PI);
    }

    function normalizeHeading(heading) {
      return ((heading % 360) + 360) % 360;
    }

    function signedHeadingDelta(targetHeading, currentHeading) {
      return ((targetHeading - currentHeading + 540) % 360) - 180;
    }

    function updateGroundArrow(button, targetHeading, currentHeading, mode) {
      if (!button || !Number.isFinite(targetHeading)) {
        if (button) button.classList.remove('visible');
        return false;
      }

      const delta = signedHeadingDelta(targetHeading, currentHeading);
      const maxVisibleAngle = 90;
      const visible = Math.abs(delta) <= maxVisibleAngle;
      button.classList.toggle('visible', visible);
      if (!visible) return false;

      const offsetX = Math.max(-14, Math.min(14, delta * .35));
      const depth = 1 - Math.min(Math.abs(delta) / maxVisibleAngle, 1);
      const scale = .82 + depth * .2;
      const rotate = delta * .18;

      button.style.setProperty('--ground-x', `${offsetX}px`);
      button.style.setProperty('--ground-scale', scale.toFixed(3));
      button.style.setProperty('--ground-rotate', `${rotate.toFixed(1)}deg`);
      button.style.setProperty('--ground-opacity', (0.36 + depth * .34).toFixed(3));
      return true;
    }

    function updateViewerCompass(element, currentHeading) {
      if (!element) return;
      const targetRotation = -normalizeHeading(currentHeading);
      const previousRotation = Number(element.dataset.compassRotation);
      let nextRotation = targetRotation;

      if (Number.isFinite(previousRotation)) {
        nextRotation = previousRotation + signedHeadingDelta(targetRotation, previousRotation);
      } else {
        element.classList.add('compass-no-transition');
        requestAnimationFrame(() => element.classList.remove('compass-no-transition'));
      }

      element.dataset.compassRotation = nextRotation.toFixed(1);
      element.style.setProperty('--north-rotate', `${nextRotation.toFixed(1)}deg`);
    }

    function updateSideOrientation(element, photo, currentHeading, forwardHeading) {
      if (!element || !hasCoordinates(photo)) return;

      const left = element.querySelector('.side-orientation-left span');
      const right = element.querySelector('.side-orientation-right span');
      if (!left || !right) return;

      const increasesForward = doesStationIncreaseForward(photo, forwardHeading);
      const lookingAlongForward = Math.abs(signedHeadingDelta(currentHeading, forwardHeading)) <= 90;
      const lookingTowardHigher = increasesForward ? lookingAlongForward : !lookingAlongForward;

      left.textContent = lookingTowardHigher ? 'Izquierda' : 'Derecha';
      right.textContent = lookingTowardHigher ? 'Derecha' : 'Izquierda';
      element.dataset.progressiveView = lookingTowardHigher ? 'higher' : 'lower';
    }

    function doesStationIncreaseForward(photo, forwardHeading) {
      const pair = findNearestForwardBackwardStations(photo, forwardHeading);
      if (pair.forward && pair.backward && pair.forward.station !== pair.backward.station) {
        return pair.forward.station > pair.backward.station;
      }

      const currentStation = estimateCurrentStation(photo, forwardHeading);
      const nextPhoto = getAdjacentGeoreferencedPhoto(photo, 1);
      if (nextPhoto && Number.isFinite(currentStation)) {
        const nextStation = estimateCurrentStation(nextPhoto, getForwardPhotoHeading(nextPhoto));
        if (Number.isFinite(nextStation) && nextStation !== currentStation) {
          return nextStation > currentStation;
        }
      }

      return true;
    }

    function goToStation(value) {
      const requestedStation = parseStationMeters(value);
      if (requestedStation === null) {
        showToast('Escribe una abscisa válida. Ejemplo: K1+250 o 1+250.', 'error');
        return;
      }

      const stationLabels = state.kmlLabelItems
        .map(label => ({ ...label, station: label.station ?? parseStationMeters(label.name) }))
        .filter(label => label.station !== null);

      if (!stationLabels.length) {
        showToast('No hay etiquetas KML con formato de abscisa para buscar.', 'error');
        return;
      }

      stationLabels.sort((a, b) => a.station - b.station);

      // Método 1: estimar la abscisa de cada foto y buscar la más cercana por estación
      const stationResult = findPhotoByEstimatedStation(stationLabels, requestedStation);

      // Método 2: interpolar posición geográfica y buscar foto más cercana por distancia
      const targetPoint = interpolateStationPosition(stationLabels, requestedStation);
      const geoPhoto = findNearestPhotoToLatLng(targetPoint);

      // Elegir el mejor resultado combinando ambos métodos
      let targetPhoto = null;
      if (stationResult && geoPhoto) {
        // Si la foto por estación tiene error < 150m, preferirla;
        // si no, usar la más cercana geográficamente como respaldo
        const geoDist = map.distance(
          L.latLng(geoPhoto.lat, geoPhoto.lng),
          L.latLng(targetPoint.lat, targetPoint.lng)
        );
        if (stationResult.stationError <= 150 || stationResult.stationError < geoDist * 1.5) {
          targetPhoto = stationResult.photo;
        } else {
          targetPhoto = geoPhoto;
        }
      } else {
        targetPhoto = stationResult?.photo || geoPhoto;
      }

      const referenceLabel = findClosestLabel(stationLabels, requestedStation);

      if (!targetPhoto) {
        showToast('No hay fotos 360 georreferenciadas para esa abscisa.', 'error');
        return;
      }

      const headingToTarget = bearingBetweenPoints(targetPhoto.lat, targetPhoto.lng, targetPoint.lat, targetPoint.lng);
      const baseHeading = getForwardPhotoHeading(targetPhoto);
      const calibratedBaseHeading = normalizeHeading(baseHeading + getOrientationOffset(targetPhoto));
      selectPhoto(targetPhoto.id, { initialYaw: signedHeadingDelta(headingToTarget, calibratedBaseHeading) });
      map.setView([targetPhoto.lat, targetPhoto.lng], Math.max(map.getZoom(), 18));

      const requestedText = formatStation(requestedStation);
      const refText = referenceLabel ? formatStation(referenceLabel.station) : '';
      const distToTarget = map.distance(
        L.latLng(targetPhoto.lat, targetPhoto.lng),
        L.latLng(targetPoint.lat, targetPoint.lng)
      );
      const estText = stationResult ? ` (est. ${formatStation(Math.round(stationResult.estimatedStation))})` : '';
      showToast(`Abscisa ${requestedText}: foto ${targetPhoto.name}${estText} a ${Math.round(distToTarget)} m del punto; ref. ${refText}.`);
    }

    function interpolateStationPosition(sortedLabels, requestedStation) {
      if (sortedLabels.length === 1) {
        return { lat: sortedLabels[0].lat, lng: sortedLabels[0].lng };
      }

      let before = null;
      let after = null;

      for (let i = 0; i < sortedLabels.length; i++) {
        if (sortedLabels[i].station <= requestedStation) {
          before = sortedLabels[i];
        }
        if (sortedLabels[i].station >= requestedStation && !after) {
          after = sortedLabels[i];
        }
      }

      if (!before && after) return { lat: after.lat, lng: after.lng };
      if (before && !after) return { lat: before.lat, lng: before.lng };
      if (before === after) return { lat: before.lat, lng: before.lng };

      const range = after.station - before.station;
      if (range <= 0) return { lat: before.lat, lng: before.lng };

      const t = (requestedStation - before.station) / range;
      return {
        lat: before.lat + (after.lat - before.lat) * t,
        lng: before.lng + (after.lng - before.lng) * t,
      };
    }

    function findPhotoByEstimatedStation(sortedLabels, requestedStation) {
      const geoPhotos = state.photos.filter(hasCoordinates);
      if (!geoPhotos.length) return null;

      let best = null;

      for (const photo of geoPhotos) {
        const photoLatLng = L.latLng(photo.lat, photo.lng);

        // Buscar las dos etiquetas más cercanas a la foto
        const labelDistances = sortedLabels.map(label => ({
          label,
          distance: map.distance(photoLatLng, L.latLng(label.lat, label.lng))
        })).sort((a, b) => a.distance - b.distance);

        if (!labelDistances.length || labelDistances[0].distance > 500) continue;

        const closestLabel = labelDistances[0].label;
        const closestDist = labelDistances[0].distance;
        const closestIdx = sortedLabels.indexOf(closestLabel);

        // Usar las etiquetas anterior y siguiente para definir el eje de la vía
        const prevLabel = closestIdx > 0 ? sortedLabels[closestIdx - 1] : null;
        const nextLabel = closestIdx < sortedLabels.length - 1 ? sortedLabels[closestIdx + 1] : null;

        let estimatedStation = closestLabel.station;

        if (prevLabel && nextLabel) {
          // Interpolar entre prevLabel y nextLabel usando proyección sobre el eje
          const axisHeading = bearingBetweenPoints(prevLabel.lat, prevLabel.lng, nextLabel.lat, nextLabel.lng);
          const photoHeading = bearingBetweenPoints(prevLabel.lat, prevLabel.lng, photo.lat, photo.lng);
          const angleDelta = signedHeadingDelta(photoHeading, axisHeading);
          const distFromPrev = map.distance(L.latLng(prevLabel.lat, prevLabel.lng), photoLatLng);
          const projection = distFromPrev * Math.cos(angleDelta * Math.PI / 180);
          const axisLength = map.distance(L.latLng(prevLabel.lat, prevLabel.lng), L.latLng(nextLabel.lat, nextLabel.lng));

          if (axisLength > 0) {
            const t = Math.max(0, Math.min(1, projection / axisLength));
            estimatedStation = prevLabel.station + t * (nextLabel.station - prevLabel.station);
          }
        } else {
          // Solo hay un vecino — proyectar sobre el eje closestLabel → vecino
          const neighborLabel = prevLabel || nextLabel;
          if (neighborLabel) {
            const axisHeading = bearingBetweenPoints(closestLabel.lat, closestLabel.lng, neighborLabel.lat, neighborLabel.lng);
            const photoHeading = bearingBetweenPoints(closestLabel.lat, closestLabel.lng, photo.lat, photo.lng);
            const angleDelta = signedHeadingDelta(photoHeading, axisHeading);
            const projection = closestDist * Math.cos(angleDelta * Math.PI / 180);
            const stationDirection = neighborLabel.station > closestLabel.station ? 1 : -1;
            estimatedStation = closestLabel.station + projection * stationDirection;
          }
        }

        const stationError = Math.abs(estimatedStation - requestedStation);
        if (!best || stationError < best.stationError) {
          best = { photo, stationError, nearestLabel: closestLabel, estimatedStation };
        }
      }

      return best;
    }

    function findClosestLabel(sortedLabels, requestedStation) {
      let best = null;
      for (const label of sortedLabels) {
        const delta = Math.abs(label.station - requestedStation);
        if (!best || delta < best.delta) best = { ...label, delta };
      }
      return best;
    }

    function findNearestPhotoToLatLng(latlng) {
      if (!latlng || !Number.isFinite(latlng.lat) || !Number.isFinite(latlng.lng)) return null;

      let best = null;
      const target = L.latLng(latlng.lat, latlng.lng);

      for (const photo of state.photos) {
        if (!hasCoordinates(photo)) continue;
        const distance = map.distance(L.latLng(photo.lat, photo.lng), target);
        if (!best || distance < best.distance) best = { photo, distance };
      }

      return best?.photo || null;
    }

    function updateProgressiveLabel(element, photo, currentHeading, forwardHeading) {
      if (!element || !hasCoordinates(photo) || !state.kmlLabelItems.length) {
        if (element) element.classList.remove('visible');
        return;
      }

      const item = findNearestDirectionalKmlLabel(photo, forwardHeading);
      if (!item) {
        element.classList.remove('visible');
        return;
      }

      const directionDelta = Math.abs(signedHeadingDelta(currentHeading, forwardHeading));
      const direction = directionDelta <= 90 ? 'adelante' : 'atrás';
      const currentStation = estimateCurrentStation(photo, forwardHeading);
      const stationPair = findNearestForwardBackwardStations(photo, forwardHeading);
      const stationHtml = currentStation !== null
        ? `<span class="station-current">Posición actual ${escapeHtml(formatStation(currentStation))}</span>`
        : `<span class="station-current">${escapeHtml(item.name)}</span>`;
      const pairText = formatStationPair(stationPair);
      element.innerHTML = `
        ${stationHtml}
        <small>${pairText || `Ref. ${escapeHtml(item.name)} · ${formatDistance(item.distance)} ${direction}`}</small>
      `;
      element.classList.add('visible');
    }

    function formatStationPair(pair) {
      const parts = [];
      if (pair?.backward) {
        parts.push(`${formatStation(pair.backward.station)} atrás ${Math.round(pair.backward.distance)} m`);
      }
      if (pair?.forward) {
        parts.push(`${formatStation(pair.forward.station)} adelante ${Math.round(pair.forward.distance)} m`);
      }
      return parts.join(' · ');
    }

    function estimateCurrentStation(photo, forwardHeading) {
      const pair = findNearestForwardBackwardStations(photo, forwardHeading);
      if (!pair.forward && !pair.backward) return null;

      if (pair.forward && pair.backward) {
        const stationIncreasesForward = pair.forward.station > pair.backward.station;
        const fromForward = stationIncreasesForward
          ? pair.forward.station - pair.forward.distance
          : pair.forward.station + pair.forward.distance;
        const fromBackward = stationIncreasesForward
          ? pair.backward.station + pair.backward.distance
          : pair.backward.station - pair.backward.distance;

        const forwardWeight = 1 / Math.max(1, pair.forward.distance * pair.forward.distance);
        const backwardWeight = 1 / Math.max(1, pair.backward.distance * pair.backward.distance);
        return Math.round(
          (fromForward * forwardWeight + fromBackward * backwardWeight) /
          (forwardWeight + backwardWeight)
        );
      }

      const estimates = [];
      if (pair.forward) {
        estimates.push(pair.forward.station - pair.forward.distance);
      }
      if (pair.backward) {
        estimates.push(pair.backward.station + pair.backward.distance);
      }

      return Math.round(estimates.reduce((sum, value) => sum + value, 0) / estimates.length);
    }

    function findNearestForwardBackwardStations(photo, forwardHeading) {
      const origin = L.latLng(photo.lat, photo.lng);
      const maxDistance = 260;
      const maxSideAngle = 68;
      let forward = null;
      let backward = null;

      for (const label of state.kmlLabelItems) {
        const station = label.station ?? parseStationMeters(label.name);
        if (station === null) continue;

        const target = L.latLng(label.lat, label.lng);
        const distance = map.distance(origin, target);
        if (!Number.isFinite(distance) || distance > maxDistance) continue;

        const heading = bearingBetweenPoints(photo.lat, photo.lng, label.lat, label.lng);
        const delta = signedHeadingDelta(heading, forwardHeading);
        const absDelta = Math.abs(delta);
        const sideAngle = Math.min(absDelta, Math.abs(180 - absDelta));
        if (sideAngle > maxSideAngle) continue;

        const item = { ...label, station, distance, angle: absDelta };
        if (absDelta <= 90) {
          if (!forward || distance < forward.distance) forward = item;
        } else if (!backward || distance < backward.distance) {
          backward = item;
        }
      }

      return { forward, backward };
    }

    function getSortedStationLabels() {
      return state.kmlLabelItems
        .map(label => ({ ...label, station: label.station ?? parseStationMeters(label.name) }))
        .filter(label => label.station !== null)
        .sort((a, b) => a.station - b.station);
    }

    function findDualViewStationTarget(photo, currentStation, direction) {
      const labels = getSortedStationLabels();
      if (!labels.length || !hasCoordinates(photo)) return null;

      if (Number.isFinite(currentStation)) {
        const candidates = labels.filter(label =>
          direction === 'lower' ? label.station < currentStation : label.station > currentStation
        );
        if (candidates.length) {
          return direction === 'lower' ? candidates[candidates.length - 1] : candidates[0];
        }
      }

      const origin = L.latLng(photo.lat, photo.lng);
      const nearest = labels
        .map(label => ({ ...label, distance: map.distance(origin, L.latLng(label.lat, label.lng)) }))
        .filter(label => Number.isFinite(label.distance))
        .sort((a, b) => a.distance - b.distance)[0];

      if (!nearest) return null;
      const idx = labels.findIndex(label => label.name === nearest.name && label.lat === nearest.lat && label.lng === nearest.lng);
      if (direction === 'lower') return labels[Math.max(0, idx - 1)] || nearest;
      return labels[Math.min(labels.length - 1, idx + 1)] || nearest;
    }

    function parseStationMeters(text) {
      const normalized = String(text || '').replace(/\s+/g, '');
      const value = normalized.match(/(?:K|KM)?(\d+)\+(\d+(?:[.,]\d+)?)/i);
      if (!value && /^\d+(?:[.,]\d+)?$/.test(normalized)) {
        const metersOnly = Number(normalized.replace(',', '.'));
        return Number.isFinite(metersOnly) ? Math.round(metersOnly) : null;
      }
      if (!value) return null;
      const km = Number(value[1]);
      const meters = Number(value[2].replace(',', '.'));
      if (!Number.isFinite(km) || !Number.isFinite(meters)) return null;
      return Math.round(km * 1000 + meters);
    }

    function formatStation(meters) {
      if (!Number.isFinite(meters)) return '';
      const sign = meters < 0 ? '-' : '';
      const absolute = Math.abs(Math.round(meters));
      const km = Math.floor(absolute / 1000);
      const m = absolute % 1000;
      return `${sign}K${km}+${String(m).padStart(3, '0')}`;
    }

    function findNearestDirectionalKmlLabel(photo, currentHeading) {
      let best = null;
      const origin = L.latLng(photo.lat, photo.lng);
      const maxAngle = 36;
      const maxDistance = 160;

      for (const label of state.kmlLabelItems) {
        const target = L.latLng(label.lat, label.lng);
        const distance = map.distance(origin, target);
        if (!Number.isFinite(distance) || distance > maxDistance) continue;

        const heading = bearingBetweenPoints(photo.lat, photo.lng, label.lat, label.lng);
        const angle = Math.abs(signedHeadingDelta(heading, currentHeading));
        if (angle > maxAngle) continue;

        const score = distance + angle * 2.8;
        if (!best || score < best.score) {
          best = { ...label, distance, angle, score };
        }
      }

      return best;
    }

    function bearingBetweenPoints(fromLat, fromLng, toLat, toLng) {
      return bearingBetweenPhotos(
        { lat: fromLat, lng: fromLng },
        { lat: toLat, lng: toLng }
      );
    }

    function formatDistance(distanceM) {
      return distanceM >= 1000
        ? `${(distanceM / 1000).toFixed(2)} km`
        : `${Math.round(distanceM)} m`;
    }

    function updateActiveViewCone(heading = 0) {
      state.viewHeading = heading;
      updateMapHeadingRotation();
      state.viewConeLayer.clearLayers();

      if (!state.photoLayerVisible) return;

      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!hasCoordinates(photo)) return;

      const cone = buildViewCone([photo.lat, photo.lng], heading, 86, 48);
      L.polygon(cone, {
        className: 'view-cone',
        stroke: false,
        fillColor: '#d946ef',
        fillOpacity: .24,
        interactive: false,
        pane: 'photoPane'
      }).addTo(state.viewConeLayer);

      L.polyline([cone[0], cone[1]], {
        color: '#f5e8ff',
        weight: 1.5,
        opacity: .62,
        interactive: false,
        pane: 'photoPane'
      }).addTo(state.viewConeLayer);

      L.polyline([cone[0], cone[cone.length - 1]], {
        color: '#f5e8ff',
        weight: 1.5,
        opacity: .62,
        interactive: false,
        pane: 'photoPane'
      }).addTo(state.viewConeLayer);
    }

    function buildViewCone(originLatLng, heading, lengthPx, widthDeg) {
      const origin = L.latLng(originLatLng);
      const zoom = map.getZoom();
      const center = map.project(origin, zoom);
      const points = [origin];
      const steps = 10;

      for (let i = 0; i <= steps; i++) {
        const angle = heading - widthDeg / 2 + (widthDeg * i / steps);
        const rad = angle * Math.PI / 180;
        const point = L.point(
          center.x + Math.sin(rad) * lengthPx,
          center.y - Math.cos(rad) * lengthPx
        );
        points.push(map.unproject(point, zoom));
      }

      return points;
    }

    // =============================
    // Herramientas de mapa
    // =============================
    function getFeatureLabelPoint(feature, layer) {
      try {
        if (feature.geometry?.type === 'Point') {
          const c = feature.geometry.coordinates;
          return L.latLng(c[1], c[0]);
        }
        if (layer.getBounds && layer.getBounds().isValid()) return layer.getBounds().getCenter();
        if (layer.getLatLng) return layer.getLatLng();
      } catch (e) {
        console.warn('No se pudo crear etiqueta KML:', e);
      }
      return null;
    }

    function changeBaseMap() {
      const selected = document.getElementById('baseMapSelect').value;
      if (state.baseLayer) map.removeLayer(state.baseLayer);
      state.baseLayer = baseMaps[selected];
      state.baseLayer.addTo(map);
    }

    function togglePhotoLayer() {
      state.photoLayerVisible = !state.photoLayerVisible;
      if (state.photoLayerVisible) {
        state.markers.addTo(map);
        state.viewConeLayer.addTo(map);
        updateActiveViewCone(state.viewHeading);
      } else {
        map.removeLayer(state.markers);
        map.removeLayer(state.viewConeLayer);
      }
    }

    function toggleImportedLayers() {
      if (state.importedLayerVisible) {
        map.removeLayer(state.importedLayers);
        if (map.hasLayer(state.kmlLabelLayers)) map.removeLayer(state.kmlLabelLayers);
      } else {
        state.importedLayers.addTo(map);
        if (state.kmlLabelsVisible) state.kmlLabelLayers.addTo(map);
      }
      state.importedLayerVisible = !state.importedLayerVisible;
    }

    function toggleKmzImages() {
      state.kmzImagesVisible = !state.kmzImagesVisible;
      const btn = document.getElementById('kmzImagesBtn');

      if (state.kmzImagesVisible) {
        btn.classList.add('primary');
        state.kmzImageLayers.addTo(map);
        refreshVisibleKmzImages();
        showToast('Imágenes KMZ activadas. Las demás capas permanecen igual.');
      } else {
        btn.classList.remove('primary');
        state.kmzImageLayers.clearLayers();
        if (map.hasLayer(state.kmzImageLayers)) map.removeLayer(state.kmzImageLayers);
        showToast('Imágenes KMZ ocultas. Las demás capas siguen visibles.');
      }
    }

    function refreshVisibleKmzImages() {
      if (!state.kmzImagesVisible) return;
      if (!state.kmzImageItems.length) return;

      const currentBounds = map.getBounds().pad(0.35);
      state.kmzImageLayers.clearLayers();

      let visibleCount = 0;
      const maxVisibleTiles = 350;

      for (const item of state.kmzImageItems) {
        if (!currentBounds.intersects(item.bounds)) continue;
        if (visibleCount >= maxVisibleTiles) break;

        const img = L.imageOverlay(item.url, item.bounds, {
          opacity: 1,
          interactive: false,
          className: 'kmz-image-tile'
        });

        state.kmzImageLayers.addLayer(img);
        visibleCount++;
      }

      if (!map.hasLayer(state.kmzImageLayers)) state.kmzImageLayers.addTo(map);
    }

    let kmzRefreshTimer=null;
    map.on('moveend zoomend',()=>{
      if(kmzRefreshTimer) clearTimeout(kmzRefreshTimer);
      kmzRefreshTimer=setTimeout(refreshVisibleKmzImages,120);
      updateActiveViewCone(state.viewHeading);
    });

    function toggleKmlLabels() {
      state.kmlLabelsVisible = !state.kmlLabelsVisible;
      const btn = document.getElementById('kmlLabelsBtn');

      if (state.kmlLabelsVisible) {
        btn.classList.add('primary');
        if (state.importedLayerVisible) state.kmlLabelLayers.addTo(map);
        showToast('Etiquetas KML activadas.');
      } else {
        btn.classList.remove('primary');
        if (map.hasLayer(state.kmlLabelLayers)) map.removeLayer(state.kmlLabelLayers);
        showToast('Etiquetas KML desactivadas.');
      }
    }

    function fitAll() {
      const layers = [];
      state.markers.eachLayer(layer => layers.push(layer));
      state.importedLayers.eachLayer(layer => layers.push(layer));
      state.kmzImageItems.forEach(item => {
        try { layers.push(L.rectangle(item.bounds, {opacity:0, fillOpacity:0})); } catch(e) {}
      });

      if (!layers.length) return;

      const group = L.featureGroup(layers);
      try {
        map.fitBounds(group.getBounds().pad(0.18));
      } catch (err) {
        console.warn('No se pudo ajustar vista:', err);
      }
    }

    function zoomToImportedContent(items) {
      const bounds = collectBounds(items);
      if (!bounds || !bounds.isValid()) return;

      try {
        map.fitBounds(bounds.pad(0.18));
      } catch (err) {
        console.warn('No se pudo ajustar a la capa importada:', err);
      }
    }

    function collectBounds(items) {
      const bounds = L.latLngBounds([]);

      (items || []).forEach(item => {
        try {
          if (!item) return;
          if (item instanceof L.LatLngBounds) {
            bounds.extend(item);
            return;
          }
          if (typeof item.getBounds === 'function') {
            const itemBounds = item.getBounds();
            if (itemBounds && itemBounds.isValid()) bounds.extend(itemBounds);
            return;
          }
          if (typeof item.eachLayer === 'function') {
            item.eachLayer(layer => {
              const layerBounds = collectBounds([layer]);
              if (layerBounds && layerBounds.isValid()) bounds.extend(layerBounds);
            });
            return;
          }
          if (typeof item.getLatLng === 'function') bounds.extend(item.getLatLng());
        } catch (err) {
          console.warn('No se pudo leer bounds de capa:', err);
        }
      });

      return bounds.isValid() ? bounds : null;
    }

    function toggleExpandedViewer() {
      const expanded = !document.body.classList.contains('viewer-expanded');
      document.body.classList.toggle('viewer-expanded', expanded);
      const btn = document.querySelector('.viewer-expand-btn');
      if (btn) {
        btn.classList.toggle('is-expanded', expanded);
        btn.title = expanded ? 'Salir de pantalla completa' : 'Expandir visor 360';
        btn.setAttribute('aria-label', btn.title);
      }
      setTimeout(() => {
        map.invalidateSize();
        if (state.viewer && typeof state.viewer.resize === 'function') {
          try { state.viewer.resize(); } catch (err) { console.warn(err); }
        }
      }, 80);
    }

    function exportGeoJSON() {
      const features = state.photos
        .filter(hasCoordinates)
        .map(p => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
          properties: {
            name: p.name,
            altitude: p.altitude,
            captureDate: p.captureDate ? String(p.captureDate) : null,
            fileLastModified: fileDate(p.file),
            type: 'Foto 360'
          }
        }));

      const geojson = { type: 'FeatureCollection', features };
      const blob = new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/geo+json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fotos_360_georreferenciadas.geojson';
      a.click();
      URL.revokeObjectURL(url);
      showToast('GeoJSON exportado con las fotos que tienen coordenadas.');
    }

    function toggleAboutModal() {
      const modal = document.getElementById('aboutModal');
      if (!modal) return;
      modal.style.display = modal.style.display === 'none' ? 'flex' : 'none';
    }

    // Cerrar modal al hacer clic fuera del diálogo
    document.getElementById('aboutModal')?.addEventListener('click', e => {
      if (e.target.classList.contains('about-backdrop')) toggleAboutModal();
    });

    function clearProject() {
      openClearProjectDialog();
    }

    function openClearProjectDialog() {
      const existing = document.querySelector('.clear-dialog-backdrop');
      if (existing) existing.remove();

      const counts = getClearableCounts();
      const backdrop = document.createElement('div');
      backdrop.className = 'clear-dialog-backdrop';
      backdrop.innerHTML = `
        <div class="clear-dialog" role="dialog" aria-modal="true" aria-labelledby="clearDialogTitle">
          <h3 id="clearDialogTitle">Limpiar proyecto</h3>
          <p>Elige qué información quieres eliminar del visor.</p>
          <label><input type="checkbox" data-clear-option="photos" ${counts.photos ? 'checked' : ''}> Fotos 360 <span>${counts.photos}</span></label>
          <label><input type="checkbox" data-clear-option="kml" ${counts.kml ? 'checked' : ''}> KML/KMZ vectores y etiquetas <span>${counts.kml}</span></label>
          <label><input type="checkbox" data-clear-option="kmzImages" ${counts.kmzImages ? 'checked' : ''}> Imágenes GroundOverlay KMZ <span>${counts.kmzImages}</span></label>
          <label><input type="checkbox" data-clear-option="dxf" ${counts.dxf ? 'checked' : ''}> DXF <span>${counts.dxf}</span></label>
          <label><input type="checkbox" data-clear-option="xml" ${counts.xml ? 'checked' : ''}> XML Civil 3D / LandXML <span>${counts.xml}</span></label>
          <label><input type="checkbox" data-clear-option="measure" ${counts.measure ? 'checked' : ''}> Mediciones <span>${counts.measure}</span></label>
          <div class="clear-dialog-actions">
            <button type="button" data-clear-cancel>Cancelar</button>
            <button type="button" class="danger" data-clear-confirm>Limpiar selección</button>
          </div>
        </div>
      `;

      backdrop.addEventListener('click', event => {
        if (event.target === backdrop || event.target.closest('[data-clear-cancel]')) {
          backdrop.remove();
        }
      });
      backdrop.querySelector('[data-clear-confirm]').addEventListener('click', () => {
        const options = {};
        backdrop.querySelectorAll('[data-clear-option]').forEach(input => {
          options[input.dataset.clearOption] = input.checked;
        });
        backdrop.remove();
        clearSelectedProjectData(options);
      });

      document.body.appendChild(backdrop);
    }

    function getClearableCounts() {
      return {
        photos: state.photos.length,
        kml: state.kmlVectorLayers.getLayers().length + state.kmlLabelLayers.getLayers().length,
        kmzImages: state.kmzImageItems.length,
        dxf: state.dxfLayers.getLayers().length,
        xml: state.xmlLayers.getLayers().length,
        measure: state.measureLayer.getLayers().length
      };
    }

    function clearSelectedProjectData(options) {
      const cleared = [];

      if (options.photos) {
        state.photos.forEach(p => URL.revokeObjectURL(p.url));
        state.photos = [];
        state.selectedId = null;
        state.coordinateMode = 'original';
        state.gpsCorrectionApplied = false;
        state.gpsCorrectionLastTreatment = 'extrapolate';
        state.orientationCalibrations = [];
        state.markers.clearLayers();
        state.viewConeLayer.clearLayers();
        cleared.push('fotos 360');
      }

      if (options.kml) {
        state.kmlVectorLayers.clearLayers();
        state.kmlLabelLayers.clearLayers();
        state.kmlLabelItems = [];
        state.kmlLabelsVisible = false;
        document.getElementById('kmlLabelsBtn')?.classList.remove('primary');
        cleared.push('KML/KMZ vectores y etiquetas');
      }

      if (options.kmzImages) {
        state.kmzImageLayers.clearLayers();
        state.kmzImageItems.forEach(item => {
          if (item.url && item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
        });
        state.kmzImageItems = [];
        document.getElementById('kmzImagesBtn')?.classList.toggle('primary', state.kmzImagesVisible);
        cleared.push('imágenes KMZ');
      }

      if (options.dxf) {
        state.dxfLayers.clearLayers();
        cleared.push('DXF');
      }

      if (options.xml) {
        state.xmlLayers.clearLayers();
        cleared.push('XML Civil 3D / LandXML');
      }

      if (options.measure) {
        clearMeasure(false);
        cleared.push('mediciones');
      }

      state.importedLayerTotal = getImportedLayerTotal();

      if (state.pickTempMarker) {
        map.removeLayer(state.pickTempMarker);
        state.pickTempMarker = null;
      }

      if (options.photos) {
        if (state.viewer && typeof state.viewer.destroy === 'function') {
          try { state.viewer.destroy(); } catch (e) { console.warn(e); }
          state.viewer = null;
        }

        document.getElementById('viewer').innerHTML = '';
        document.getElementById('viewerEmpty').style.display = 'grid';
        document.body.classList.remove('viewer-expanded');
        document.getElementById('photoList').innerHTML = '';
      }

      updateStats();
      renderPhotoList();
      updateCoordinateModeControl();
      refreshVisibleKmzImages();
      resetFileInputs();
      showToast(cleared.length ? `Se limpió: ${cleared.join(', ')}.` : 'No seleccionaste capas para limpiar.');
    }

    function getImportedLayerTotal() {
      return state.kmlVectorLayers.getLayers().length
        + state.kmzImageItems.length
        + state.dxfLayers.getLayers().length
        + state.xmlLayers.getLayers().length;
    }

    function resetFileInputs() {
      ['photoInput', 'folderInput', 'kmlInput', 'dxfInput', 'xmlInput'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = '';
      });
    }

    function initResizableSplit() {
      const main = document.getElementById('mainSplit');
      const splitter = document.getElementById('splitter');
      if (!main || !splitter) return;

      let dragging = false;

      splitter.addEventListener('mousedown', () => {
        dragging = true;
        document.body.classList.add('resizing');
      });

      window.addEventListener('mousemove', e => {
        if (!dragging) return;

        const rect = main.getBoundingClientRect();
        const y = e.clientY - rect.top;
        const minMap = 140;
        const minViewer = 140;
        const total = rect.height;

        if (y < minMap || y > total - minViewer) return;

        const mapPx = y;
        const viewerPx = total - y - 8;
        main.style.gridTemplateRows = `${mapPx}px 8px ${viewerPx}px`;

        setTimeout(() => {
          map.invalidateSize();
          if (state.viewer && typeof state.viewer.resize === 'function') {
            try { state.viewer.resize(); } catch (err) { console.warn(err); }
          }
        }, 20);
      });

      window.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false;
        document.body.classList.remove('resizing');
        map.invalidateSize();
        if (state.viewer && typeof state.viewer.resize === 'function') {
          try { state.viewer.resize(); } catch (err) { console.warn(err); }
        }
      });
    }

    initResizableSplit();

    function escapeHtml(text) {
      return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }

    updateStats();

    // =============================
    // Perfil de elevación (#6)
    // =============================
    function toggleElevationProfile() {
      state.elevationVisible = !state.elevationVisible;
      let panel = document.getElementById('elevationPanel');
      if (state.elevationVisible) {
        if (!panel) {
          panel = document.createElement('div');
          panel.id = 'elevationPanel';
          panel.className = 'elevation-panel';
          document.querySelector('.map-wrap').appendChild(panel);
        }
        renderElevationProfile(panel);
        panel.style.display = 'block';
      } else if (panel) {
        panel.style.display = 'none';
      }
    }

    function renderElevationProfile(panel) {
      const geoPhotos = state.photos.filter(p => hasCoordinates(p) && Number.isFinite(p.altitude));
      if (geoPhotos.length < 2) {
        panel.innerHTML = '<div class="elev-empty">No hay suficientes fotos con datos de altitud EXIF.</div>';
        return;
      }

      let cumDist = 0;
      const points = [{ dist: 0, alt: geoPhotos[0].altitude, id: geoPhotos[0].id, name: geoPhotos[0].name }];
      for (let i = 1; i < geoPhotos.length; i++) {
        cumDist += map.distance(
          L.latLng(geoPhotos[i - 1].lat, geoPhotos[i - 1].lng),
          L.latLng(geoPhotos[i].lat, geoPhotos[i].lng)
        );
        points.push({ dist: cumDist, alt: geoPhotos[i].altitude, id: geoPhotos[i].id, name: geoPhotos[i].name });
      }

      const W = 440, H = 120, PAD = { t: 12, r: 14, b: 24, l: 44 };
      const plotW = W - PAD.l - PAD.r;
      const plotH = H - PAD.t - PAD.b;
      const maxDist = points[points.length - 1].dist || 1;
      const alts = points.map(p => p.alt);
      const minAlt = Math.min(...alts) - 2;
      const maxAlt = Math.max(...alts) + 2;
      const altRange = maxAlt - minAlt || 1;

      const toX = d => PAD.l + (d / maxDist) * plotW;
      const toY = a => PAD.t + plotH - ((a - minAlt) / altRange) * plotH;

      let pathD = `M ${toX(points[0].dist)} ${toY(points[0].alt)}`;
      for (let i = 1; i < points.length; i++) {
        pathD += ` L ${toX(points[i].dist)} ${toY(points[i].alt)}`;
      }
      const fillD = pathD + ` L ${toX(points[points.length - 1].dist)} ${PAD.t + plotH} L ${PAD.l} ${PAD.t + plotH} Z`;

      const activeIdx = points.findIndex(p => p.id === state.selectedId);

      let dotsHtml = '';
      points.forEach((p, i) => {
        const cx = toX(p.dist);
        const cy = toY(p.alt);
        const isActive = i === activeIdx;
        dotsHtml += `<circle cx="${cx}" cy="${cy}" r="${isActive ? 5 : 3}" fill="${isActive ? '#d946ef' : '#f59e0b'}" stroke="${isActive ? '#fff' : '#1f2937'}" stroke-width="1.5" class="elev-dot" data-idx="${i}" style="cursor:pointer"/>`;
      });

      const gridLines = 4;
      let gridHtml = '';
      for (let i = 0; i <= gridLines; i++) {
        const alt = minAlt + (altRange * i / gridLines);
        const y = toY(alt);
        gridHtml += `<line x1="${PAD.l}" y1="${y}" x2="${W - PAD.r}" y2="${y}" stroke="rgba(255,255,255,.1)" stroke-width="0.5"/>`;
        gridHtml += `<text x="${PAD.l - 4}" y="${y + 3}" text-anchor="end" fill="rgba(255,255,255,.5)" font-size="8">${Math.round(alt)}m</text>`;
      }

      const distLabels = 5;
      let distHtml = '';
      for (let i = 0; i <= distLabels; i++) {
        const d = (maxDist * i / distLabels);
        const x = toX(d);
        distHtml += `<text x="${x}" y="${H - 4}" text-anchor="middle" fill="rgba(255,255,255,.5)" font-size="8">${(d / 1000).toFixed(1)}km</text>`;
      }

      panel.innerHTML = `
        <div class="elev-header"><b>Perfil de elevación</b><button class="elev-close" onclick="toggleElevationProfile()">&times;</button></div>
        <svg viewBox="0 0 ${W} ${H}" class="elev-svg">
          ${gridHtml}
          ${distHtml}
          <path d="${fillD}" fill="rgba(245,158,11,.12)" stroke="none"/>
          <path d="${pathD}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linejoin="round"/>
          ${dotsHtml}
        </svg>
      `;

      panel.querySelectorAll('.elev-dot').forEach(dot => {
        dot.addEventListener('click', () => {
          const idx = parseInt(dot.dataset.idx);
          if (points[idx]) selectPhoto(points[idx].id);
        });
      });
    }

    // =============================
    // Doble visión (#7) — vista dividida adelante/atrás con espejo
    // =============================
    function toggleDualView() {
      const photo = state.photos.find(p => p.id === state.selectedId);
      if (!photo) { showToast('Selecciona una foto primero.', 'error'); return; }

      state.dualViewActive = !state.dualViewActive;
      const btn = document.querySelector('.viewer-dualview-btn');

      if (state.dualViewActive) {
        if (btn) btn.classList.add('active');
        launchDualView(photo);
      } else {
        if (btn) btn.classList.remove('active');
        closeDualView();
      }
    }

    function launchDualView(photo) {
      closeDualView();

      const idx = state.photos.findIndex(p => p.id === photo.id);
      const total = state.photos.length;
      const baseHeading = getForwardPhotoHeading(photo);
      const calibratedBaseHeading = normalizeHeading(baseHeading + getOrientationOffset(photo));
      const currentStation = hasCoordinates(photo) ? estimateCurrentStation(photo, baseHeading) : null;
      const lowerTarget = findDualViewStationTarget(photo, currentStation, 'lower');
      const higherTarget = findDualViewStationTarget(photo, currentStation, 'higher');
      const yawLower = (hasCoordinates(photo) && lowerTarget)
        ? signedHeadingDelta(bearingBetweenPoints(photo.lat, photo.lng, lowerTarget.lat, lowerTarget.lng), calibratedBaseHeading)
        : 180;
      const yawHigher = (hasCoordinates(photo) && higherTarget)
        ? signedHeadingDelta(bearingBetweenPoints(photo.lat, photo.lng, higherTarget.lat, higherTarget.lng), calibratedBaseHeading)
        : 0;
      const stationText = currentStation !== null ? formatStation(currentStation) : '';

      const hasPrev = idx > 0;
      const hasNextNav = idx < total - 1;

      const dualContainer = document.createElement('div');
      dualContainer.id = 'dualViewContainer';
      dualContainer.className = 'dualview-container dualview-transition-in';
      dualContainer.innerHTML = `
        <div class="dualview-header">
          <div class="dualview-header-left">
            <button class="dualview-nav-btn" data-dir="prev" title="Foto anterior" ${hasPrev ? '' : 'disabled'}>&larr;</button>
            <span class="dualview-photo-counter">${idx + 1} / ${total}</span>
            <button class="dualview-nav-btn" data-dir="next" title="Foto siguiente" ${hasNextNav ? '' : 'disabled'}>&rarr;</button>
          </div>
          <div class="dualview-header-center">
            <span class="dualview-info-station">Doble visi&oacute;n</span>
          </div>
          <div class="dualview-header-right">
            <button class="dualview-close" type="button" title="Cerrar doble visi&oacute;n">&times;</button>
          </div>
        </div>
        <div class="dualview-panels">
          <div class="dualview-panel" id="dualPanelFront">
            <div class="dualview-label">&larr; Menores</div>
            <div class="dualview-position">${stationText ? escapeHtml(stationText) : 'Sin posici&oacute;n'}</div>
          </div>
          <div class="dualview-divider"></div>
          <div class="dualview-panel" id="dualPanelBack">
            <div class="dualview-label">Mayores &rarr;</div>
            <div class="dualview-position">${stationText ? escapeHtml(stationText) : 'Sin posici&oacute;n'}</div>
          </div>
        </div>
      `;

      function dualNavigate(dir) {
        const curIdx = state.photos.findIndex(p => p.id === state.selectedId);
        if (curIdx < 0) return;
        const newIdx = dir === 'next' ? curIdx + 1 : curIdx - 1;
        if (newIdx < 0 || newIdx >= state.photos.length) return;
        const newPhoto = state.photos[newIdx];
        dualContainer.classList.remove('dualview-transition-in', 'dualview-transition-next', 'dualview-transition-prev');
        dualContainer.classList.add(`dualview-transition-${dir}`, 'dualview-transition-out');
        setTimeout(() => {
          state.selectedId = newPhoto.id;
          refreshMarkers();
          renderPhotoList();
          updateStats();
          if (hasCoordinates(newPhoto)) map.setView([newPhoto.lat, newPhoto.lng], Math.max(map.getZoom(), 18));
          launchDualView(newPhoto);
        }, 440);
      }

      dualContainer.querySelector('.dualview-close').addEventListener('click', () => {
        state.dualViewActive = false;
        const btn = document.querySelector('.viewer-dualview-btn');
        if (btn) btn.classList.remove('active');
        closeDualView();
      });

      dualContainer.querySelectorAll('.dualview-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => dualNavigate(btn.dataset.dir));
      });

      document.body.appendChild(dualContainer);

      const panelFront = document.getElementById('dualPanelFront');
      const panelBack = document.getElementById('dualPanelBack');

      const frontViewer = createDual360(panelFront, photo, yawLower);
      const backViewer = createDual360(panelBack, photo, yawHigher);

      dualContainer._viewers = [frontViewer, backViewer];

      const handleKey = e => {
        if (!document.getElementById('dualViewContainer')) { window.removeEventListener('keydown', handleKey); return; }
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); dualNavigate('next'); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); dualNavigate('prev'); }
        if (e.key === 'Escape') {
          state.dualViewActive = false;
          const dbtn = document.querySelector('.viewer-dualview-btn');
          if (dbtn) dbtn.classList.remove('active');
          closeDualView();
          window.removeEventListener('keydown', handleKey);
        }
      };
      window.addEventListener('keydown', handleKey);
      dualContainer._keyHandler = handleKey;
      setTimeout(() => {
        dualContainer.classList.remove('dualview-transition-in', 'dualview-transition-next', 'dualview-transition-prev');
      }, 620);
    }

    function closeDualView() {
      const existing = document.getElementById('dualViewContainer');
      if (existing) {
        if (existing._viewers) {
          existing._viewers.forEach(v => { try { v.destroy(); } catch(e) {} });
        }
        if (existing._keyHandler) {
          window.removeEventListener('keydown', existing._keyHandler);
        }
        existing.remove();
      }
    }

    function createDual360(container, photo, yawOffset) {
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 300;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(75, w / h, 1, 1100);
      camera.target = new THREE.Vector3(0, 0, 0);

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      container.appendChild(renderer.domElement);

      const geometry = new THREE.SphereGeometry(500, 64, 48);
      geometry.scale(-1, 1, 1);

      let isInteracting = false;
      let downX = 0, downY = 0;
      let lon = yawOffset, downLon = 0;
      let lat = 0, downLat = 0;
      let animId = null;
      let disposed = false;
      let material = null, mesh = null;

      const onMove = (lon, lat) => {};
      const viewerObj = {
        onMove,
        setView(newLon, newLat) {
          lon = newLon;
          lat = newLat;
        },
        destroy() {
          disposed = true;
          if (animId) cancelAnimationFrame(animId);
          container.removeEventListener('pointerdown', onDown);
          window.removeEventListener('pointermove', onPMove);
          window.removeEventListener('pointerup', onUp);
          container.removeEventListener('wheel', onWheel);
          if (mesh) scene.remove(mesh);
          if (material?.map) material.map.dispose();
          if (material) material.dispose();
          geometry.dispose();
          renderer.dispose();
        }
      };

      const textureLoader = new THREE.TextureLoader();
      textureLoader.load(photo.url, texture => {
        if (disposed) return;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        material = new THREE.MeshBasicMaterial({ map: texture });
        mesh = new THREE.Mesh(geometry, material);
        scene.add(mesh);
        animate();
      });

      function onDown(e) {
        isInteracting = true;
        downX = e.clientX; downY = e.clientY;
        downLon = lon; downLat = lat;
      }

      function onPMove(e) {
        if (!isInteracting) return;
        lon = (downX - e.clientX) * 0.15 + downLon;
        lat = (e.clientY - downY) * 0.15 + downLat;
        if (viewerObj.onMove) viewerObj.onMove(lon, lat);
      }

      function onUp() { isInteracting = false; }

      function onWheel(e) {
        e.preventDefault();
        camera.fov += e.deltaY * 0.035;
        camera.fov = Math.max(25, Math.min(105, camera.fov));
        camera.updateProjectionMatrix();
      }

      function animate() {
        if (disposed) return;
        animId = requestAnimationFrame(animate);
        lat = Math.max(-85, Math.min(85, lat));
        const phi = THREE.MathUtils.degToRad(90 - lat);
        const theta = THREE.MathUtils.degToRad(lon);
        camera.target.x = 500 * Math.sin(phi) * Math.cos(theta);
        camera.target.y = 500 * Math.cos(phi);
        camera.target.z = 500 * Math.sin(phi) * Math.sin(theta);
        camera.lookAt(camera.target);
        renderer.render(scene, camera);
      }

      container.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onPMove);
      window.addEventListener('pointerup', onUp);
      container.addEventListener('wheel', onWheel, { passive: false });

      const ro = new ResizeObserver(() => {
        if (disposed) return;
        const nw = container.clientWidth || 400;
        const nh = container.clientHeight || 300;
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      });
      ro.observe(container);

      return viewerObj;
    }

    // =============================
    // Exportar PDF directo (#10)
    // =============================
    function exportPdfDirect() {
      if (!state.records.length) {
        showToast('No hay registros para exportar.', 'error');
        return;
      }

      const cfg = state.reportConfig;
      const recs = state.records;
      const dateStr = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });

      const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      let findingsHtml = '';
      recs.forEach((r, i) => {
        findingsHtml += `
        <div style="page-break-inside:avoid;margin-bottom:20px;border:1px solid #d1d5db;border-radius:8px;overflow:hidden">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#1e3a5f;color:#fff">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="background:#f59e0b;color:#1e3a5f;font-weight:900;border-radius:50%;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;font-size:12px">${i + 1}</span>
              <span style="font-weight:700;font-size:13px">${esc(r.type)}</span>
            </div>
            <div style="text-align:right;font-size:11px;opacity:.88">
              <div>Ubic. aprox: ${esc(r.position || 'Sin abscisa')}</div>
              ${r.abscisaRegistro ? '<div>Abscisa reg: ' + esc(r.abscisaRegistro) + '</div>' : ''}
              <div>${esc(r.dateDisplay)}</div>
            </div>
          </div>
          <div style="display:flex;gap:0">
            <div style="flex:0 0 50%;max-width:50%;background:#0f172a;display:flex;align-items:center;justify-content:center;padding:6px">
              <img src="${r.screenshot}" style="width:100%;height:auto;border-radius:4px;display:block">
            </div>
            <div style="flex:1;padding:14px;font-size:12px">
              <div style="font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px">Observación</div>
              <p style="margin:0;line-height:1.5;color:#1f2937">${esc(r.notes)}</p>
              <div style="margin-top:10px;border-top:1px solid #e5e7eb;padding-top:8px;font-size:11px;color:#6b7280">
                <div><strong>Foto:</strong> ${esc(r.photoName)}</div>
                ${r.lat ? '<div><strong>Coord:</strong> ' + r.lat.toFixed(6) + ', ' + r.lng.toFixed(6) + '</div>' : ''}
                <div><strong>Inspector:</strong> ${esc(r.reporter)}${r.cargo ? ' — ' + esc(r.cargo) : ''}</div>
              </div>
            </div>
          </div>
        </div>`;
      });

      const logo1 = cfg.logo1 ? `<img src="${cfg.logo1}" style="max-height:60px;max-width:160px;object-fit:contain">` : '';
      const logo2 = cfg.logo2 ? `<img src="${cfg.logo2}" style="max-height:60px;max-width:160px;object-fit:contain">` : '';

      const types = {};
      recs.forEach(r => { types[r.type] = (types[r.type] || 0) + 1; });
      let typeSummary = '';
      Object.entries(types).forEach(([t, c]) => {
        typeSummary += `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #e5e7eb;font-size:12px"><span>${esc(t)}</span><strong>${c}</strong></div>`;
      });

      const printWindow = window.open('', '_blank');
      if (!printWindow) { showToast('No se pudo abrir ventana para imprimir. Revisa el bloqueador de popups.', 'error'); return; }

      printWindow.document.write(`<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><title>Informe - ${esc(cfg.projectName || 'Proyecto')}</title>
<style>
  @page { size: A4; margin: 15mm 12mm; }
  * { box-sizing: border-box; }
  body { margin:0; font-family:'Segoe UI',Inter,Arial,sans-serif; color:#1f2937; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .report { max-width:800px; margin:0 auto; }
</style></head><body>
<div class="report">
  <div style="display:flex;align-items:center;justify-content:space-between;padding:20px 24px;background:linear-gradient(135deg,#1e3a5f,#2d5a87);color:#fff;border-radius:8px 8px 0 0">
    ${logo1}
    <div style="text-align:center;flex:1;padding:0 16px">
      <h1 style="margin:0;font-size:18px;letter-spacing:.04em">INFORME DE INSPECCIÓN VIAL</h1>
      <h2 style="margin:4px 0 0;font-size:13px;font-weight:400;opacity:.88">${esc(cfg.projectName || 'Proyecto de Obra Vial')}</h2>
      <p style="margin:2px 0 0;font-size:11px;opacity:.7">${dateStr}</p>
    </div>
    ${logo2}
  </div>
  <div style="display:flex;background:#f8fafc;border-bottom:2px solid #e5e7eb;font-size:12px;text-align:center">
    <div style="flex:1;padding:12px"><strong style="display:block;font-size:18px;color:#1e3a5f">${recs.length}</strong><span style="color:#6b7280;text-transform:uppercase;font-size:10px">Hallazgos</span></div>
    <div style="flex:1;padding:12px;border-left:1px solid #e5e7eb"><strong style="display:block;font-size:14px;color:#1e3a5f">${esc(cfg.reporter || '-')}</strong><span style="color:#6b7280;text-transform:uppercase;font-size:10px">Inspector</span></div>
    <div style="flex:1;padding:12px;border-left:1px solid #e5e7eb"><strong style="display:block;font-size:14px;color:#1e3a5f">${esc(cfg.cargo || '-')}</strong><span style="color:#6b7280;text-transform:uppercase;font-size:10px">Cargo</span></div>
  </div>
  <div style="padding:16px 24px;border-bottom:2px solid #e5e7eb">
    <h3 style="margin:0 0 8px;font-size:12px;text-transform:uppercase;color:#6b7280">Resumen por tipo</h3>
    ${typeSummary}
  </div>
  <div style="padding:20px 24px">
    <h2 style="margin:0 0 16px;font-size:16px;color:#1e3a5f;border-bottom:2px solid #f59e0b;padding-bottom:6px">Detalle de hallazgos</h2>
    ${findingsHtml}
  </div>
  <div style="padding:14px 24px;background:#f8fafc;border-top:2px solid #e5e7eb;text-align:center;font-size:10px;color:#9ca3af">
    <p>Informe generado por <strong>Visor 360 Georreferenciado</strong> — ${dateStr}</p>
  </div>
</div>
</body></html>`);
      printWindow.document.close();
      setTimeout(() => {
        printWindow.print();
      }, 600);
      showToast('Ventana de impresión abierta. Usa "Guardar como PDF" en el diálogo de impresión.');
    }

    // =============================
    // Informe de registros / hallazgos
    // =============================

    function toggleReportMode(viewerContainer) {
      state.reportMode = !state.reportMode;
      const overlay = viewerContainer.querySelector('.report-overlay');
      const btn = viewerContainer.querySelector('.viewer-report-btn');

      if (state.reportMode) {
        overlay.classList.add('active');
        if (btn) btn.classList.add('active');
        initReportDrawing(viewerContainer, overlay);
        showToast('Dibuja un rectángulo sobre el hallazgo. Presiona Esc para cancelar.');
      } else {
        overlay.classList.remove('active');
        if (btn) btn.classList.remove('active');
        cleanupReportDrawing(overlay);
      }
    }

    function initReportDrawing(viewerContainer, overlay) {
      let startX = 0, startY = 0;
      let drawing = false;
      let rectEl = null;

      function getPos(e) {
        const r = overlay.getBoundingClientRect();
        const cx = e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
        const cy = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
        return { x: cx - r.left, y: cy - r.top };
      }

      function onDown(e) {
        e.preventDefault();
        e.stopPropagation();
        const pos = getPos(e);
        startX = pos.x;
        startY = pos.y;
        drawing = true;
        if (rectEl) rectEl.remove();
        rectEl = document.createElement('div');
        rectEl.className = 'report-rect-preview';
        overlay.appendChild(rectEl);
      }

      function onMove(e) {
        if (!drawing || !rectEl) return;
        e.preventDefault();
        const pos = getPos(e);
        const x = Math.min(startX, pos.x);
        const y = Math.min(startY, pos.y);
        const w = Math.abs(pos.x - startX);
        const h = Math.abs(pos.y - startY);
        rectEl.style.left = x + 'px';
        rectEl.style.top = y + 'px';
        rectEl.style.width = w + 'px';
        rectEl.style.height = h + 'px';
      }

      function onUp() {
        if (!drawing || !rectEl) return;
        drawing = false;
        const w = parseFloat(rectEl.style.width);
        const h = parseFloat(rectEl.style.height);
        if (w < 20 || h < 20) {
          rectEl.remove();
          rectEl = null;
          showToast('Dibuja un rectángulo más grande para marcar el hallazgo.', 'error');
          return;
        }
        const rect = {
          x: parseFloat(rectEl.style.left),
          y: parseFloat(rectEl.style.top),
          w, h
        };
        captureAnnotatedScreenshot(viewerContainer, rect, overlay);
      }

      function onKey(e) {
        if (e.key === 'Escape') {
          exitReportMode(viewerContainer, overlay);
        }
      }

      overlay.addEventListener('pointerdown', onDown);
      overlay.addEventListener('pointermove', onMove);
      overlay.addEventListener('pointerup', onUp);
      window.addEventListener('keydown', onKey);
      overlay._reportCleanup = () => {
        overlay.removeEventListener('pointerdown', onDown);
        overlay.removeEventListener('pointermove', onMove);
        overlay.removeEventListener('pointerup', onUp);
        window.removeEventListener('keydown', onKey);
      };
    }

    function exitReportMode(viewerContainer, overlay) {
      state.reportMode = false;
      overlay.classList.remove('active');
      const btn = viewerContainer.querySelector('.viewer-report-btn');
      if (btn) btn.classList.remove('active');
      cleanupReportDrawing(overlay);
    }

    function cleanupReportDrawing(overlay) {
      if (overlay._reportCleanup) {
        overlay._reportCleanup();
        overlay._reportCleanup = null;
      }
      overlay.innerHTML = '';
    }

    function captureAnnotatedScreenshot(viewerContainer, rect, overlay) {
      const canvas3D = viewerContainer.querySelector('canvas');
      if (!canvas3D) {
        showToast('No se pudo capturar la vista 360.', 'error');
        return;
      }

      const tmp = document.createElement('canvas');
      tmp.width = canvas3D.width;
      tmp.height = canvas3D.height;
      const ctx = tmp.getContext('2d');
      ctx.drawImage(canvas3D, 0, 0);

      const sx = canvas3D.width / canvas3D.clientWidth;
      const sy = canvas3D.height / canvas3D.clientHeight;
      const rx = rect.x * sx;
      const ry = rect.y * sy;
      const rw = rect.w * sx;
      const rh = rect.h * sy;

      ctx.save();
      ctx.strokeStyle = '#ff3b3b';
      ctx.lineWidth = Math.max(3, 4 * Math.max(sx, sy));
      ctx.setLineDash([14, 7]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 59, 59, 0.13)';
      ctx.fillRect(rx, ry, rw, rh);

      ctx.fillStyle = 'rgba(255, 59, 59, 0.88)';
      const tag = `HALLAZGO #${state.records.length + 1}`;
      const fontSize = Math.max(16, 20 * Math.max(sx, sy));
      ctx.font = `bold ${fontSize}px Inter, Segoe UI, sans-serif`;
      const tagW = ctx.measureText(tag).width + 16;
      const tagH = fontSize + 10;
      ctx.fillRect(rx, ry - tagH, tagW, tagH);
      ctx.fillStyle = '#fff';
      ctx.fillText(tag, rx + 8, ry - 7);
      ctx.restore();

      const screenshot = tmp.toDataURL('image/jpeg', 0.88);
      exitReportMode(viewerContainer, overlay);
      openRecordDialog(screenshot);
    }

    const DEFAULT_CATEGORIES = [
      'Daño en pavimento',
      'Señalización deficiente',
      'Obstrucción de vía',
      'Drenaje',
      'Estructura',
      'Vegetación invasiva',
      'Seguridad vial',
      'Otro',
    ];

    function loadCustomCategories() {
      try {
        const raw = localStorage.getItem('visor360_customCategories');
        if (raw) state.customCategories = JSON.parse(raw);
      } catch (_) {}
    }

    function saveCustomCategories() {
      localStorage.setItem('visor360_customCategories', JSON.stringify(state.customCategories));
    }

    loadCustomCategories();

    function getAllCategories() {
      return [...DEFAULT_CATEGORIES, ...state.customCategories];
    }

    function addCustomCategory(name) {
      const trimmed = name.trim();
      if (!trimmed || getAllCategories().includes(trimmed)) return false;
      state.customCategories.push(trimmed);
      saveCustomCategories();
      return true;
    }

    function removeCustomCategory(name) {
      const idx = state.customCategories.indexOf(name);
      if (idx === -1) return false;
      state.customCategories.splice(idx, 1);
      saveCustomCategories();
      return true;
    }

    function buildTypeOptions() {
      let html = '<optgroup label="Categorías predeterminadas">';
      html += DEFAULT_CATEGORIES.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
      html += '</optgroup>';
      if (state.customCategories.length) {
        html += '<optgroup label="Categorías personalizadas">';
        html += state.customCategories.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
        html += '</optgroup>';
      }
      return html;
    }

    function openRecordDialog(screenshot) {
      const old = document.querySelector('.record-dialog-backdrop');
      if (old) old.remove();

      const photo = state.photos.find(p => p.id === state.selectedId);
      const photoName = photo ? photo.name : 'Sin foto activa';

      let estimatedStation = '';
      if (photo && hasCoordinates(photo)) {
        const heading = getForwardPhotoHeading(photo);
        const station = estimateCurrentStation(photo, heading);
        if (station !== null) estimatedStation = formatStation(station);
      }

      const photoLat = photo?.lat ?? null;
      const photoLng = photo?.lng ?? null;
      const coordStr = (photoLat !== null && photoLng !== null)
        ? `${photoLat.toFixed(6)}, ${photoLng.toFixed(6)}`
        : 'Sin coordenadas';

      const now = new Date();
      const dateStr = now.toLocaleString('es-CO');

      const lastType = state.reportConfig.lastType;

      const backdrop = document.createElement('div');
      backdrop.className = 'record-dialog-backdrop';
      backdrop.innerHTML = `
        <div class="record-dialog">
          <h3>Registrar hallazgo en la vía</h3>
          <div class="record-dialog-body">
            <div class="record-dialog-screenshot">
              <img src="${screenshot}" alt="Captura del hallazgo">
            </div>
            <div class="record-dialog-form">
              <label>Tipo de hallazgo
                <div class="type-select-row">
                  <select data-field="type">
                    ${buildTypeOptions()}
                  </select>
                  <button type="button" class="add-category-btn" data-action="addCategory" title="Agregar nueva categoría">+</button>
                  <button type="button" class="manage-category-btn" data-action="manageCategories" title="Administrar categorías">⚙</button>
                </div>
                <input data-field="typeCustom" type="text" placeholder="Escribe la nueva categoría..." style="display:none;margin-top:6px">
                <div class="custom-categories-panel" style="display:none"></div>
              </label>
              <label>Observación / Nota
                <textarea data-field="notes" rows="3" placeholder="Describe el hallazgo encontrado en la vía..."></textarea>
              </label>
              <div class="record-dialog-row">
                <label>Ubicación aproximada
                  <div class="record-fixed-value">${escapeHtml(estimatedStation || 'Sin abscisa estimada')}</div>
                  <input type="hidden" data-field="position" value="${escapeHtml(estimatedStation)}">
                </label>
                <label>Coordenada
                  <div class="record-fixed-value">${escapeHtml(coordStr)}</div>
                </label>
              </div>
              <label>Abscisa registro <span class="field-optional">(opcional)</span>
                <input data-field="abscisaRegistro" type="text" placeholder="Ej: K1+250">
              </label>
              <div class="record-dialog-row">
                <label>Quién informa
                  <input data-field="reporter" type="text" value="${escapeHtml(state.reportConfig.reporter)}" placeholder="Nombre del inspector">
                </label>
                <label>Cargo
                  <input data-field="cargo" type="text" value="${escapeHtml(state.reportConfig.cargo)}" placeholder="Cargo o rol">
                </label>
              </div>
              <label>Nombre del proyecto
                <input data-field="project" type="text" value="${escapeHtml(state.reportConfig.projectName)}" placeholder="Nombre del proyecto vial">
              </label>
              <div class="record-dialog-meta">
                <small>Foto origen: ${escapeHtml(photoName)}</small>
                <small>Fecha captura: ${dateStr}</small>
              </div>
            </div>
          </div>
          <div class="record-dialog-actions">
            <button type="button" data-action="cancel">Cancelar</button>
            <button type="button" class="primary" data-action="save">Guardar registro</button>
          </div>
        </div>
      `;

      const typeSelect = backdrop.querySelector('[data-field="type"]');
      const typeCustomInput = backdrop.querySelector('[data-field="typeCustom"]');
      const addCategoryBtn = backdrop.querySelector('[data-action="addCategory"]');
      const manageCategoryBtn = backdrop.querySelector('[data-action="manageCategories"]');
      const categoriesPanel = backdrop.querySelector('.custom-categories-panel');

      function refreshTypeSelect(selectValue) {
        typeSelect.innerHTML = buildTypeOptions();
        if (selectValue && [...typeSelect.options].some(o => o.value === selectValue)) {
          typeSelect.value = selectValue;
        }
      }

      function renderCategoriesPanel() {
        if (!state.customCategories.length) {
          categoriesPanel.innerHTML = '<p class="cat-panel-empty">No hay categorías personalizadas</p>';
          return;
        }
        categoriesPanel.innerHTML = state.customCategories.map(cat =>
          `<div class="cat-panel-item">
            <span>${escapeHtml(cat)}</span>
            <button type="button" class="cat-delete-btn" data-cat="${escapeHtml(cat)}" title="Eliminar categoría">✕</button>
          </div>`
        ).join('');
        categoriesPanel.querySelectorAll('.cat-delete-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const catName = btn.getAttribute('data-cat');
            if (removeCustomCategory(catName)) {
              refreshTypeSelect(typeSelect.value === catName ? '' : typeSelect.value);
              renderCategoriesPanel();
              showToast(`Categoría "${catName}" eliminada.`);
            }
          });
        });
      }

      addCategoryBtn.addEventListener('click', () => {
        const isVisible = typeCustomInput.style.display !== 'none';
        if (isVisible) {
          const newCat = typeCustomInput.value.trim();
          if (addCustomCategory(newCat)) {
            refreshTypeSelect(newCat);
            typeCustomInput.value = '';
            typeCustomInput.style.display = 'none';
            addCategoryBtn.textContent = '+';
            if (categoriesPanel.style.display !== 'none') renderCategoriesPanel();
            showToast(`Categoría "${newCat}" agregada.`);
          } else if (newCat && getAllCategories().includes(newCat)) {
            typeSelect.value = newCat;
            typeCustomInput.value = '';
            typeCustomInput.style.display = 'none';
            addCategoryBtn.textContent = '+';
          } else {
            typeCustomInput.focus();
          }
        } else {
          typeCustomInput.style.display = 'block';
          typeCustomInput.focus();
          addCategoryBtn.textContent = '✓';
        }
      });

      manageCategoryBtn.addEventListener('click', () => {
        const isVisible = categoriesPanel.style.display !== 'none';
        categoriesPanel.style.display = isVisible ? 'none' : 'block';
        if (!isVisible) renderCategoriesPanel();
      });

      typeCustomInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addCategoryBtn.click();
        }
      });

      if (lastType && [...typeSelect.options].some(o => o.value === lastType)) {
        typeSelect.value = lastType;
      }

      backdrop.querySelector('[data-action="cancel"]').addEventListener('click', () => backdrop.remove());
      backdrop.addEventListener('click', e => { if (e.target === backdrop) backdrop.remove(); });

      backdrop.querySelector('[data-action="save"]').addEventListener('click', () => {
        const notes = backdrop.querySelector('[data-field="notes"]').value.trim();
        if (!notes) {
          showToast('Escribe una observación antes de guardar el registro.', 'error');
          backdrop.querySelector('[data-field="notes"]').focus();
          return;
        }

        const type = backdrop.querySelector('[data-field="type"]').value;
        const position = backdrop.querySelector('[data-field="position"]').value;
        const abscisaRegistro = (backdrop.querySelector('[data-field="abscisaRegistro"]')?.value || '').trim();
        const reporter = backdrop.querySelector('[data-field="reporter"]').value.trim();
        const cargo = backdrop.querySelector('[data-field="cargo"]').value.trim();
        const project = backdrop.querySelector('[data-field="project"]').value.trim();

        state.reportConfig.reporter = reporter;
        state.reportConfig.cargo = cargo;
        state.reportConfig.projectName = project;
        state.reportConfig.lastType = type;

        const record = {
          id: createId(),
          screenshot,
          type,
          notes,
          position,
          abscisaRegistro: abscisaRegistro || null,
          reporter,
          cargo,
          project,
          photoName,
          photoId: state.selectedId,
          lat: photoLat,
          lng: photoLng,
          coordenada: coordStr,
          date: now.toISOString(),
          dateDisplay: dateStr,
        };

        state.records.push(record);
        backdrop.remove();
        updateRecordsBadge();
        updateRecordsPanel();
        showToast(`Registro #${state.records.length} guardado: ${type} — ${position || 'sin ubicación'}.`);
      });

      document.body.appendChild(backdrop);
      backdrop.querySelector('[data-field="notes"]').focus();
    }

    function updateRecordsBadge() {
      document.querySelectorAll('.report-badge').forEach(el => {
        el.textContent = state.records.length || '';
        el.style.display = state.records.length > 0 ? 'inline-flex' : 'none';
      });
      document.querySelectorAll('.records-count').forEach(el => {
        el.textContent = state.records.length;
      });
    }

    function toggleRecordsPanel() {
      let panel = document.querySelector('.records-panel');
      if (panel) {
        panel.classList.toggle('open');
        if (panel.classList.contains('open')) updateRecordsPanel();
        return;
      }

      panel = document.createElement('div');
      panel.className = 'records-panel open';
      panel.innerHTML = `
        <div class="records-panel-header">
          <h3>Registros del recorrido</h3>
          <button class="records-panel-close" type="button" title="Cerrar panel">&times;</button>
        </div>
        <div class="records-panel-config">
          <label class="logo-upload-label">
            <span>Logo izquierdo</span>
            <input type="file" accept="image/*" data-logo="logo1">
            <span class="logo-preview" data-preview="logo1">${state.reportConfig.logo1 ? '<img src="' + state.reportConfig.logo1 + '">' : 'Sin logo'}</span>
          </label>
          <label class="logo-upload-label">
            <span>Logo derecho</span>
            <input type="file" accept="image/*" data-logo="logo2">
            <span class="logo-preview" data-preview="logo2">${state.reportConfig.logo2 ? '<img src="' + state.reportConfig.logo2 + '">' : 'Sin logo'}</span>
          </label>
        </div>
        <div class="records-panel-list"></div>
        <div class="records-panel-footer">
          <button type="button" class="primary" onclick="exportReport()">Exportar informe</button>
          <button type="button" class="danger" onclick="clearRecords()">Limpiar registros</button>
        </div>
      `;

      panel.querySelector('.records-panel-close').addEventListener('click', () => panel.classList.remove('open'));

      panel.querySelectorAll('[data-logo]').forEach(input => {
        input.addEventListener('change', e => {
          const key = input.dataset.logo;
          const file = e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            state.reportConfig[key] = reader.result;
            const preview = panel.querySelector(`[data-preview="${key}"]`);
            if (preview) preview.innerHTML = `<img src="${reader.result}">`;
            showToast(`Logo ${key === 'logo1' ? 'izquierdo' : 'derecho'} cargado.`);
          };
          reader.readAsDataURL(file);
        });
      });

      document.body.appendChild(panel);
      updateRecordsPanel();
    }

    function updateRecordsPanel() {
      const list = document.querySelector('.records-panel-list');
      if (!list) return;

      if (!state.records.length) {
        list.innerHTML = '<p class="records-empty">No hay registros aún. Usa el botón "Registrar hallazgo" en el visor 360.</p>';
        return;
      }

      list.innerHTML = '';
      state.records.forEach((record, i) => {
        const card = document.createElement('div');
        card.className = 'record-card';
        card.innerHTML = `
          <img src="${record.screenshot}" class="record-card-img" alt="Hallazgo ${i + 1}">
          <div class="record-card-info">
            <strong>#${i + 1} — ${escapeHtml(record.type)}</strong>
            <small>Aprox: ${escapeHtml(record.position || 'Sin abscisa')}${record.abscisaRegistro ? ' · Reg: ' + escapeHtml(record.abscisaRegistro) : ''}</small>
            <small>${escapeHtml(record.coordenada || (record.lat && record.lng ? record.lat.toFixed(6) + ', ' + record.lng.toFixed(6) : 'Sin coordenada'))}</small>
            <small>${escapeHtml(record.notes.length > 60 ? record.notes.slice(0, 57) + '...' : record.notes)}</small>
            <small>${escapeHtml(record.dateDisplay)}</small>
          </div>
          <div class="record-card-actions">
            <button class="record-card-edit" type="button" title="Editar registro" data-edit="${record.id}">&#9998;</button>
            <button class="record-card-delete" type="button" title="Eliminar registro" data-delete="${record.id}">&times;</button>
          </div>
        `;
        card.querySelector('[data-edit]').addEventListener('click', e => {
          e.stopPropagation();
          openEditRecordDialog(record.id);
        });
        card.querySelector('[data-delete]').addEventListener('click', e => {
          e.stopPropagation();
          const idx = state.records.findIndex(r => r.id === record.id);
          if (idx >= 0) {
            state.records.splice(idx, 1);
            updateRecordsBadge();
            updateRecordsPanel();
            showToast('Registro eliminado.');
          }
        });
        list.appendChild(card);
      });
    }

    function openEditRecordDialog(recordId) {
      const record = state.records.find(r => r.id === recordId);
      if (!record) return;

      const old = document.querySelector('.record-dialog-backdrop');
      if (old) old.remove();

      const coordStr = record.coordenada || (record.lat && record.lng ? record.lat.toFixed(6) + ', ' + record.lng.toFixed(6) : 'Sin coordenada');

      const backdrop = document.createElement('div');
      backdrop.className = 'record-dialog-backdrop';
      backdrop.innerHTML = `
        <div class="record-dialog">
          <h3>Editar registro #${state.records.indexOf(record) + 1}</h3>
          <div class="record-dialog-body">
            <div class="record-dialog-screenshot">
              <img src="${record.screenshot}" alt="Captura del hallazgo">
            </div>
            <div class="record-dialog-form">
              <label>Tipo de hallazgo
                <div class="type-select-row">
                  <select data-field="type">
                    ${buildTypeOptions()}
                  </select>
                  <button type="button" class="add-category-btn" data-action="addCategory" title="Agregar nueva categoría">+</button>
                  <button type="button" class="manage-category-btn" data-action="manageCategories" title="Administrar categorías">⚙</button>
                </div>
                <input data-field="typeCustom" type="text" placeholder="Escribe la nueva categoría..." style="display:none;margin-top:6px">
                <div class="custom-categories-panel" style="display:none"></div>
              </label>
              <label>Observación / Nota
                <textarea data-field="notes" rows="3">${escapeHtml(record.notes)}</textarea>
              </label>
              <div class="record-dialog-row">
                <label>Ubicación aproximada
                  <div class="record-fixed-value">${escapeHtml(record.position || 'Sin abscisa')}</div>
                </label>
                <label>Coordenada
                  <div class="record-fixed-value">${escapeHtml(coordStr)}</div>
                </label>
              </div>
              <label>Abscisa registro <span class="field-optional">(opcional)</span>
                <input data-field="abscisaRegistro" type="text" value="${escapeHtml(record.abscisaRegistro || '')}" placeholder="Ej: K1+250">
              </label>
              <div class="record-dialog-row">
                <label>Quién informa
                  <input data-field="reporter" type="text" value="${escapeHtml(record.reporter)}" placeholder="Nombre del inspector">
                </label>
                <label>Cargo
                  <input data-field="cargo" type="text" value="${escapeHtml(record.cargo)}" placeholder="Cargo o rol">
                </label>
              </div>
              <label>Nombre del proyecto
                <input data-field="project" type="text" value="${escapeHtml(record.project)}" placeholder="Nombre del proyecto vial">
              </label>
              <div class="record-dialog-meta">
                <small>Foto origen: ${escapeHtml(record.photoName)}</small>
                <small>Fecha captura: ${escapeHtml(record.dateDisplay)}</small>
              </div>
            </div>
          </div>
          <div class="record-dialog-actions">
            <button type="button" data-action="cancel">Cancelar</button>
            <button type="button" class="primary" data-action="save">Guardar cambios</button>
          </div>
        </div>
      `;

      const typeSelect = backdrop.querySelector('[data-field="type"]');
      if ([...typeSelect.options].some(o => o.value === record.type)) {
        typeSelect.value = record.type;
      }

      const typeCustomInput = backdrop.querySelector('[data-field="typeCustom"]');
      const addCategoryBtn = backdrop.querySelector('[data-action="addCategory"]');
      const manageCategoryBtn = backdrop.querySelector('[data-action="manageCategories"]');
      const categoriesPanel = backdrop.querySelector('.custom-categories-panel');

      function refreshTypeSelect(selectValue) {
        typeSelect.innerHTML = buildTypeOptions();
        if (selectValue && [...typeSelect.options].some(o => o.value === selectValue)) {
          typeSelect.value = selectValue;
        }
      }

      function renderCategoriesPanel() {
        if (!state.customCategories.length) {
          categoriesPanel.innerHTML = '<p class="cat-panel-empty">No hay categorías personalizadas</p>';
          return;
        }
        categoriesPanel.innerHTML = state.customCategories.map(cat =>
          `<div class="cat-panel-item">
            <span>${escapeHtml(cat)}</span>
            <button type="button" class="cat-delete-btn" data-cat="${escapeHtml(cat)}" title="Eliminar categoría">✕</button>
          </div>`
        ).join('');
        categoriesPanel.querySelectorAll('.cat-delete-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const catName = btn.getAttribute('data-cat');
            if (removeCustomCategory(catName)) {
              refreshTypeSelect(typeSelect.value === catName ? '' : typeSelect.value);
              renderCategoriesPanel();
              showToast(`Categoría "${catName}" eliminada.`);
            }
          });
        });
      }

      addCategoryBtn.addEventListener('click', () => {
        const isVisible = typeCustomInput.style.display !== 'none';
        if (isVisible) {
          const newCat = typeCustomInput.value.trim();
          if (addCustomCategory(newCat)) {
            refreshTypeSelect(newCat);
            typeCustomInput.value = '';
            typeCustomInput.style.display = 'none';
            addCategoryBtn.textContent = '+';
            if (categoriesPanel.style.display !== 'none') renderCategoriesPanel();
            showToast(`Categoría "${newCat}" agregada.`);
          } else if (newCat && getAllCategories().includes(newCat)) {
            typeSelect.value = newCat;
            typeCustomInput.value = '';
            typeCustomInput.style.display = 'none';
            addCategoryBtn.textContent = '+';
          } else {
            typeCustomInput.focus();
          }
        } else {
          typeCustomInput.style.display = 'block';
          typeCustomInput.focus();
          addCategoryBtn.textContent = '✓';
        }
      });

      manageCategoryBtn.addEventListener('click', () => {
        const isVisible = categoriesPanel.style.display !== 'none';
        categoriesPanel.style.display = isVisible ? 'none' : 'block';
        if (!isVisible) renderCategoriesPanel();
      });

      typeCustomInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addCategoryBtn.click();
        }
      });

      backdrop.querySelector('[data-action="cancel"]').addEventListener('click', () => backdrop.remove());
      backdrop.addEventListener('click', e => { if (e.target === backdrop) backdrop.remove(); });

      backdrop.querySelector('[data-action="save"]').addEventListener('click', () => {
        const notes = backdrop.querySelector('[data-field="notes"]').value.trim();
        if (!notes) {
          showToast('Escribe una observación antes de guardar.', 'error');
          backdrop.querySelector('[data-field="notes"]').focus();
          return;
        }

        record.type = typeSelect.value;
        record.notes = notes;
        record.abscisaRegistro = (backdrop.querySelector('[data-field="abscisaRegistro"]')?.value || '').trim() || null;
        record.reporter = backdrop.querySelector('[data-field="reporter"]').value.trim();
        record.cargo = backdrop.querySelector('[data-field="cargo"]').value.trim();
        record.project = backdrop.querySelector('[data-field="project"]').value.trim();

        state.reportConfig.reporter = record.reporter;
        state.reportConfig.cargo = record.cargo;
        state.reportConfig.projectName = record.project;
        state.reportConfig.lastType = record.type;

        backdrop.remove();
        updateRecordsPanel();
        showToast('Registro actualizado.');
      });

      document.body.appendChild(backdrop);
      backdrop.querySelector('[data-field="notes"]').focus();
    }

    function clearRecords() {
      if (!state.records.length) return;
      if (!confirm(`¿Eliminar los ${state.records.length} registros del recorrido?`)) return;
      state.records = [];
      updateRecordsBadge();
      updateRecordsPanel();
      showToast('Todos los registros fueron eliminados.');
    }

    function exportReport() {
      if (!state.records.length) {
        showToast('No hay registros para exportar.', 'error');
        return;
      }

      const cfg = state.reportConfig;
      const recs = state.records;
      const dateStr = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });

      const esc = s => String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

      let findingsHtml = '';
      recs.forEach((r, i) => {
        findingsHtml += `
        <div class="finding" style="page-break-inside:avoid;margin-bottom:28px;border:1px solid #d1d5db;border-radius:10px;overflow:hidden;background:#fff">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 18px;background:#1e3a5f;color:#fff">
            <div style="display:flex;align-items:center;gap:12px">
              <span style="background:#f59e0b;color:#1e3a5f;font-weight:900;border-radius:50%;width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;font-size:14px">${i + 1}</span>
              <span style="font-weight:700;font-size:15px">${esc(r.type)}</span>
            </div>
            <div style="text-align:right;font-size:12px;opacity:.88">
              <div>Ubic. aprox: ${esc(r.position || 'Sin abscisa')}</div>
              ${r.abscisaRegistro ? '<div>Abscisa reg: ' + esc(r.abscisaRegistro) + '</div>' : ''}
              <div>${esc(r.dateDisplay)}</div>
            </div>
          </div>
          <div style="display:flex;gap:0">
            <div style="flex:0 0 55%;max-width:55%;background:#0f172a;display:flex;align-items:center;justify-content:center;padding:8px">
              <img src="${r.screenshot}" style="width:100%;height:auto;border-radius:6px;display:block" alt="Hallazgo ${i + 1}">
            </div>
            <div style="flex:1;padding:18px;display:flex;flex-direction:column;gap:10px">
              <div style="font-weight:700;font-size:13px;color:#374151;text-transform:uppercase;letter-spacing:.04em">Observación</div>
              <p style="margin:0;font-size:14px;line-height:1.55;color:#1f2937">${esc(r.notes)}</p>
              <div style="margin-top:auto;border-top:1px solid #e5e7eb;padding-top:10px;font-size:12px;color:#6b7280">
                <div><strong>Foto origen:</strong> ${esc(r.photoName)}</div>
                ${r.lat ? '<div><strong>Coordenada:</strong> ' + r.lat.toFixed(6) + ', ' + r.lng.toFixed(6) + '</div>' : ''}
                ${r.abscisaRegistro ? '<div><strong>Abscisa registro:</strong> ' + esc(r.abscisaRegistro) + '</div>' : ''}
                <div><strong>Inspector:</strong> ${esc(r.reporter)}${r.cargo ? ' — ' + esc(r.cargo) : ''}</div>
              </div>
            </div>
          </div>
        </div>`;
      });

      const logo1 = cfg.logo1
        ? `<img src="${cfg.logo1}" style="max-height:72px;max-width:180px;object-fit:contain" alt="Logo">`
        : '<div style="width:80px"></div>';
      const logo2 = cfg.logo2
        ? `<img src="${cfg.logo2}" style="max-height:72px;max-width:180px;object-fit:contain" alt="Logo">`
        : '<div style="width:80px"></div>';

      const types = {};
      recs.forEach(r => { types[r.type] = (types[r.type] || 0) + 1; });
      let typeSummary = '';
      Object.entries(types).forEach(([t, c]) => {
        typeSummary += `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #e5e7eb"><span>${esc(t)}</span><strong>${c}</strong></div>`;
      });

      const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Informe de Inspección — ${esc(cfg.projectName || 'Proyecto Vial')}</title>
<style>
  @page { size: A4; margin: 18mm 14mm; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .no-print { display: none !important; }
    .finding { page-break-inside: avoid; }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Segoe UI', Inter, Roboto, Arial, sans-serif;
    color: #1f2937;
    background: #f3f4f6;
    line-height: 1.5;
  }
  .report {
    max-width: 900px;
    margin: 0 auto;
    background: #fff;
    box-shadow: 0 4px 24px rgba(0,0,0,.08);
  }
  .report-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 28px 32px;
    background: linear-gradient(135deg, #1e3a5f, #2d5a87);
    color: #fff;
  }
  .report-header-center {
    text-align: center;
    flex: 1;
    padding: 0 20px;
  }
  .report-header-center h1 {
    margin: 0;
    font-size: 22px;
    letter-spacing: .04em;
    font-weight: 900;
  }
  .report-header-center h2 {
    margin: 6px 0 0;
    font-size: 15px;
    font-weight: 400;
    opacity: .88;
  }
  .report-header-center p {
    margin: 4px 0 0;
    font-size: 12px;
    opacity: .7;
  }
  .summary-bar {
    display: flex;
    gap: 0;
    background: #f8fafc;
    border-bottom: 2px solid #e5e7eb;
  }
  .summary-item {
    flex: 1;
    padding: 16px 20px;
    text-align: center;
    border-right: 1px solid #e5e7eb;
  }
  .summary-item:last-child { border-right: 0; }
  .summary-item strong {
    display: block;
    font-size: 22px;
    color: #1e3a5f;
  }
  .summary-item span {
    display: block;
    font-size: 11px;
    color: #6b7280;
    text-transform: uppercase;
    letter-spacing: .06em;
    margin-top: 2px;
  }
  .type-summary {
    padding: 20px 32px;
    background: #fff;
    border-bottom: 2px solid #e5e7eb;
  }
  .type-summary h3 {
    margin: 0 0 10px;
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #6b7280;
  }
  .findings-section {
    padding: 24px 32px 40px;
  }
  .findings-section h2 {
    margin: 0 0 20px;
    font-size: 18px;
    color: #1e3a5f;
    border-bottom: 2px solid #f59e0b;
    padding-bottom: 8px;
  }
  .report-footer {
    padding: 18px 32px;
    background: #f8fafc;
    border-top: 2px solid #e5e7eb;
    text-align: center;
    font-size: 11px;
    color: #9ca3af;
  }
  .print-btn {
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 100;
    padding: 12px 24px;
    background: #1e3a5f;
    color: #fff;
    border: none;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0,0,0,.2);
  }
  .print-btn:hover { background: #2d5a87; }
</style>
</head>
<body>
  <button class="print-btn no-print" onclick="window.print()">Imprimir / Guardar PDF</button>
  <div class="report">
    <div class="report-header">
      ${logo1}
      <div class="report-header-center">
        <h1>INFORME DE INSPECCIÓN VIAL</h1>
        <h2>${esc(cfg.projectName || 'Proyecto de Obra Vial')}</h2>
        <p>${dateStr}</p>
      </div>
      ${logo2}
    </div>

    <div class="summary-bar">
      <div class="summary-item"><strong>${recs.length}</strong><span>Hallazgos</span></div>
      <div class="summary-item"><strong>${esc(cfg.reporter || '-')}</strong><span>Inspector</span></div>
      <div class="summary-item"><strong>${esc(cfg.cargo || '-')}</strong><span>Cargo</span></div>
      <div class="summary-item"><strong>${dateStr}</strong><span>Fecha informe</span></div>
    </div>

    <div class="type-summary">
      <h3>Resumen por tipo de hallazgo</h3>
      ${typeSummary}
    </div>

    <div class="findings-section">
      <h2>Detalle de hallazgos</h2>
      ${findingsHtml}
    </div>

    <div class="report-footer">
      <p>Informe generado por <strong>Visor 360 Georreferenciado</strong> — ${dateStr}</p>
      <p>Este documento fue generado automáticamente a partir del recorrido de inspección visual.</p>
    </div>
  </div>
</body>
</html>`;

      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `informe_inspeccion_${new Date().toISOString().slice(0, 10)}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Informe exportado con ${recs.length} hallazgos. Ábrelo en el navegador e imprime como PDF.`);
    }

    // =============================
    // Persistencia con IndexedDB
    // =============================
    const DB_NAME = 'visor360_db';
    const DB_VERSION = 1;
    const STORE_PHOTOS = 'photos';

    function openDB() {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = event => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
            db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }

    async function savePhotosToDB() {
      try {
        const db = await openDB();
        const tx = db.transaction(STORE_PHOTOS, 'readwrite');
        const store = tx.objectStore(STORE_PHOTOS);
        store.clear();

        for (const photo of state.photos) {
          const fileBuffer = await photo.file.arrayBuffer();
          store.put({
            id: photo.id,
            name: photo.name,
            fileName: photo.file.name,
            fileType: photo.file.type,
            fileLastModified: photo.file.lastModified,
            fileBuffer,
            lat: photo.lat,
            lng: photo.lng,
            altitude: photo.altitude,
            originalGps: photo.originalGps || null,
            correctedGps: photo.correctedGps || null,
            gpsCorrectionStatus: photo.gpsCorrectionStatus || 'original',
            captureDate: photo.captureDate ? String(photo.captureDate) : null,
            loadedAt: photo.loadedAt.toISOString(),
          });
        }

        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        db.close();
      } catch (err) {
        console.warn('No se pudo guardar en IndexedDB:', err);
      }
    }

    async function loadPhotosFromDB() {
      try {
        const db = await openDB();
        const tx = db.transaction(STORE_PHOTOS, 'readonly');
        const store = tx.objectStore(STORE_PHOTOS);
        const request = store.getAll();

        const records = await new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        db.close();

        if (!records || !records.length) return;

        for (const record of records) {
          const file = new File(
            [record.fileBuffer],
            record.fileName,
            { type: record.fileType, lastModified: record.fileLastModified }
          );
          const url = URL.createObjectURL(file);

          state.photos.push({
            id: record.id,
            file,
            url,
            name: record.name,
            lat: record.lat,
            lng: record.lng,
            altitude: record.altitude,
            originalGps: record.originalGps || { lat: record.lat, lng: record.lng, altitude: record.altitude },
            correctedGps: record.correctedGps || null,
            gpsCorrectionStatus: record.gpsCorrectionStatus || 'original',
            captureDate: record.captureDate,
            loadedAt: new Date(record.loadedAt),
            marker: null,
          });
        }

        refreshMarkers();
        renderPhotoList();
        updateCoordinateModeControl();
        updateStats();
        zoomToPhotoItems(state.photos);
        showToast(`Sesion restaurada: ${state.photos.length} foto(s) recuperadas.`);
      } catch (err) {
        console.warn('No se pudo restaurar desde IndexedDB:', err);
      }
    }

    let saveDebounceTimer = null;
    function scheduleSaveToDB() {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = setTimeout(savePhotosToDB, 1200);
    }

    const _origHandlePhotos = handlePhotos;
    handlePhotos = async function(fileList) {
      await _origHandlePhotos(fileList);
      scheduleSaveToDB();
    };

    const _origSetPhotoCoordinate = setPhotoCoordinate;
    setPhotoCoordinate = function(photo, lat, lng, centerMap) {
      _origSetPhotoCoordinate(photo, lat, lng, centerMap);
      scheduleSaveToDB();
    };

    const _origDeleteActivePhoto = deleteActivePhoto;
    deleteActivePhoto = function() {
      _origDeleteActivePhoto();
      scheduleSaveToDB();
    };

    const _origClearSelectedProjectData = clearSelectedProjectData;
    clearSelectedProjectData = function(options) {
      _origClearSelectedProjectData(options);
      if (options.photos) scheduleSaveToDB();
    };

    loadPhotosFromDB();

    // =============================
    // Guardar y cargar sesión
    // =============================

    async function saveSession() {
      if (!state.photos.length && !state.records.length) {
        showToast('No hay datos en la sesión para guardar.', 'error');
        return;
      }

      const projectName = state.reportConfig.projectName
        ? state.reportConfig.projectName.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _-]/g, '').replace(/\s+/g, '_').slice(0, 40)
        : 'visor360';
      const defaultName = `${projectName}_${new Date().toISOString().slice(0, 10)}.v360session`;

      let fileHandle = null;
      if (window.showSaveFilePicker) {
        try {
          fileHandle = await window.showSaveFilePicker({
            suggestedName: defaultName,
            types: [{
              description: 'Sesión Visor 360',
              accept: { 'application/json': ['.v360session'] },
            }],
          });
        } catch (pickerErr) {
          if (pickerErr.name === 'AbortError') return;
        }
      }

      try {
        const photosMeta = state.photos.map(photo => ({
          id: photo.id,
          name: photo.name,
          fileName: photo.file.name,
          fileType: photo.file.type,
          lat: photo.lat,
          lng: photo.lng,
          altitude: photo.altitude,
          originalGps: photo.originalGps || null,
          correctedGps: photo.correctedGps || null,
          gpsCorrectionStatus: photo.gpsCorrectionStatus || 'original',
          captureDate: photo.captureDate ? String(photo.captureDate) : null,
          loadedAt: photo.loadedAt.toISOString(),
        }));

        const session = {
          version: 3,
          savedAt: new Date().toISOString(),
          reportConfig: {
            reporter: state.reportConfig.reporter,
            cargo: state.reportConfig.cargo,
            projectName: state.reportConfig.projectName,
            lastType: state.reportConfig.lastType,
            logo1: state.reportConfig.logo1,
            logo2: state.reportConfig.logo2,
          },
          customCategories: state.customCategories,
          records: state.records,
          photos: photosMeta,
          coordinateMode: state.coordinateMode,
          gpsCorrectionApplied: state.gpsCorrectionApplied,
          gpsCorrectionLastTreatment: state.gpsCorrectionLastTreatment,
          orientationCalibrations: state.orientationCalibrations,
          layerFiles: state.loadedLayerFiles,
        };

        const json = JSON.stringify(session, null, 2);
        const blob = new Blob([json], { type: 'application/json' });

        if (fileHandle) {
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = defaultName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        }

        showToast(`Sesión guardada: ${photosMeta.length} foto(s), ${state.records.length} registro(s). Al cargar, selecciona la carpeta de fotos.`);
      } catch (err) {
        console.error('Error al guardar sesión:', err);
        showToast('Error al guardar la sesión: ' + (err.message || err), 'error');
      }
    }

    async function loadSession(sessionFile) {
      if (!sessionFile) return;

      showToast('Leyendo archivo de sesión...');

      let session;
      try {
        const text = await sessionFile.text();
        session = JSON.parse(text);
      } catch (parseErr) {
        showToast('El archivo no es válido: ' + parseErr.message, 'error');
        return;
      }

      if (!session.version || !session.photos) {
        showToast('Archivo de sesión inválido o incompleto.', 'error');
        return;
      }

      if (!session.photos.length) {
        showToast('La sesión no contiene fotos referenciadas.', 'error');
        return;
      }

      const hasData = state.photos.length || state.records.length;
      if (hasData && !confirm('Se reemplazará la sesión actual. ¿Continuar?')) return;

      showToast('Selecciona la carpeta que contiene las fotos de esta sesión...');

      let photoFiles = [];
      if (session.photos.length) {
        showToast('Selecciona la carpeta que contiene las fotos 360...');
        const folderInput = document.getElementById('sessionFolderInput');
        const files = await new Promise(resolve => {
          const handler = () => {
            resolve([...folderInput.files]);
            folderInput.value = '';
            folderInput.removeEventListener('change', handler);
          };
          folderInput.addEventListener('change', handler);
          folderInput.click();
        });
        if (!files.length) return;
        photoFiles = files.filter(f => /^image\//i.test(f.type)).map(f => ({ file: f, path: f.webkitRelativePath || f.name }));
      }

      try {
        state.photos.forEach(p => { if (p.url) URL.revokeObjectURL(p.url); });
        state.photos = [];
        state.records = [];
        state.selectedId = null;
        state.loadedLayerFiles = [];
        state.orientationCalibrations = [];
        state.markers.clearLayers();
        state.viewConeLayer.clearLayers();
        state.importedLayers.clearLayers();
        state.kmlVectorLayers.clearLayers();
        state.dxfLayers.clearLayers();
        state.xmlLayers.clearLayers();
        state.kmzImageLayers.clearLayers();
        state.kmlLabelLayers.clearLayers();
        state.kmzImageItems = [];
        state.kmlLabelItems = [];
        state.importedLayerTotal = 0;

        if (session.reportConfig) {
          state.reportConfig.reporter = session.reportConfig.reporter || '';
          state.reportConfig.cargo = session.reportConfig.cargo || '';
          state.reportConfig.projectName = session.reportConfig.projectName || '';
          state.reportConfig.lastType = session.reportConfig.lastType || '';
          state.reportConfig.logo1 = session.reportConfig.logo1 || null;
          state.reportConfig.logo2 = session.reportConfig.logo2 || null;
        }

        if (session.customCategories && session.customCategories.length) {
          state.customCategories = session.customCategories;
          saveCustomCategories();
        }

        if (session.records) {
          state.records = session.records;
        }

        const fileMap = new Map();
        photoFiles.forEach(pf => {
          fileMap.set(pf.file.name.toLowerCase(), pf);
          const pathKey = pf.path.toLowerCase();
          if (!fileMap.has(pathKey)) fileMap.set(pathKey, pf);
        });

        let restored = 0;
        let notFound = 0;
        for (const p of session.photos) {
          const nameKey = (p.fileName || '').toLowerCase();
          const pathKey = (p.name || '').toLowerCase();
          const match = fileMap.get(nameKey) || fileMap.get(pathKey);

          if (!match) {
            notFound++;
            continue;
          }

          const url = URL.createObjectURL(match.file);
          state.photos.push({
            id: p.id || createId(),
            file: match.file,
            url,
            name: p.name || match.path || match.file.name,
            lat: p.lat ?? null,
            lng: p.lng ?? null,
            altitude: p.altitude ?? null,
            originalGps: p.originalGps || { lat: p.lat ?? null, lng: p.lng ?? null, altitude: p.altitude ?? null },
            correctedGps: p.correctedGps || null,
            gpsCorrectionStatus: p.gpsCorrectionStatus || 'original',
            captureDate: p.captureDate || null,
            loadedAt: p.loadedAt ? new Date(p.loadedAt) : new Date(),
            marker: null,
          });
          restored++;
        }

        refreshMarkers();
        renderPhotoList();
        updateStats();
        state.coordinateMode = session.coordinateMode === 'corrected' ? 'corrected' : 'original';
        state.gpsCorrectionApplied = !!session.gpsCorrectionApplied;
        state.gpsCorrectionLastTreatment = session.gpsCorrectionLastTreatment || 'extrapolate';
        state.orientationCalibrations = Array.isArray(session.orientationCalibrations)
          ? session.orientationCalibrations
          : [];
        applyCoordinateModeToPhotos(state.coordinateMode);
        refreshMarkers();
        renderPhotoList();
        updateStats();
        updateCoordinateModeControl();
        updateRecordsBadge();
        if (state.photos.length) zoomToPhotoItems(state.photos);
        scheduleSaveToDB();

        let layersRestored = 0;
        if (session.layerFiles && session.layerFiles.length) {
          for (const lf of session.layerFiles) {
            if (!lf.data) continue;
            try {
              let restoredFile;
              if (lf.type === 'kml') {
                const bytes = new Uint8Array(lf.data);
                restoredFile = new File([bytes], lf.name, { type: lf.mime || 'application/vnd.google-earth.kml+xml' });
                state.loadedLayerFiles.push({ type: 'kml', name: lf.name, data: lf.data, mime: lf.mime });
                await handleKmlKmz(restoredFile);
              } else if (lf.type === 'dxf') {
                restoredFile = new File([lf.data], lf.name, { type: 'application/dxf' });
                state.loadedLayerFiles.push({ type: 'dxf', name: lf.name, data: lf.data });
                await handleDxf(restoredFile);
              } else if (lf.type === 'xml') {
                restoredFile = new File([lf.data], lf.name, { type: 'application/xml' });
                state.loadedLayerFiles.push({ type: 'xml', name: lf.name, data: lf.data });
                await handleCivilXml(restoredFile);
              }
              layersRestored++;
            } catch (layerErr) {
              console.warn('Error restaurando capa:', lf.name, layerErr);
            }
          }
        }

        let msg = `Sesión cargada: ${restored} foto(s), ${state.records.length} registro(s)`;
        if (layersRestored > 0) msg += `, ${layersRestored} capa(s)`;
        msg += '.';
        if (notFound > 0) msg += ` ${notFound} foto(s) no encontradas.`;
        showToast(msg);
      } catch (err) {
        console.error('Error al restaurar sesión:', err);
        showToast('Error al restaurar la sesión: ' + (err.message || err), 'error');
      }
    }

    document.getElementById('loadSessionInput').addEventListener('change', e => {
      const sf = e.target.files[0];
      if (sf) loadSession(sf);
      e.target.value = '';
    });

    // =============================
    // Soporte tactil mejorado para visor 360
    // =============================
    (function initTouchSupport() {
      const container = document.getElementById('viewer');

      container.addEventListener('touchstart', e => {
        if (e.touches.length >= 1 && e.target.closest('#viewer canvas, #viewer')) {
          e.preventDefault();
        }
      }, { passive: false });

      container.addEventListener('touchmove', e => {
        if (e.touches.length >= 1 && e.target.closest('#viewer canvas, #viewer')) {
          e.preventDefault();
        }
      }, { passive: false });

      let lastPinchDistance = null;

      container.addEventListener('touchstart', e => {
        if (e.touches.length === 2) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          lastPinchDistance = Math.hypot(dx, dy);
        }
      });

      container.addEventListener('touchmove', e => {
        if (e.touches.length === 2 && lastPinchDistance !== null) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const newDistance = Math.hypot(dx, dy);
          const delta = lastPinchDistance - newDistance;
          lastPinchDistance = newDistance;

          const fakeWheel = new WheelEvent('wheel', {
            deltaY: delta * 1.8,
            clientX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
            clientY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
          });
          container.dispatchEvent(fakeWheel);
        }
      });

      container.addEventListener('touchend', () => {
        lastPinchDistance = null;
      });
    })();
