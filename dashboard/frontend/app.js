/* KnightAngle Technician-Guided Front ADAS Calibration Workstation (Pure Frontend) */
(function () {
  "use strict";

  const DEFAULT_REPAIR_SHOP = {
    shop_name: "KnightAngle Calibration Center",
    shop_address: "Plot 42, Auto Diagnostic Park, Pune MH",
    shop_zip: "411019",
    shop_phone: "+91 20 2740 8810",
    shop_email: "service@knightangle.io",
    workstation_sn: "KA-WS-202600189",
  };

  const DIAGNOSTIC_SYSTEMS_OK = [
    "1. Video Processing Module (VPM)",
    "2. Side Obstacle Detection Control Module - Left (SODCM_L)",
    "3. Side Obstacle Detection Control Module - Right (SODCM_R)",
    "4. Parking Assist Control Module (PACM)",
    "5. Frontview Camera - Windshield (FCW)",
  ];

  const VEHICLES = [
    {
      id: "TATA-NEXON-2024-IN",
      default_vin: "MAT627165R1A04821",
      vin_prefixes: ["MAT627", "MAT"],
      manufacturer: "Tata Motors",
      model: "Nexon",
      year: 2024,
      variant: "Fearless+ S (ADAS Pack)",
      camera_type: "Front Monocular (Mando)",
      camera_position: "Upper Center Windshield",
      procedure: "STATIC-KA-NX24",
      software_version: "V49.25",
      app_version: "V1.00.024",
      diagnostic_path: "ADAS Calibration",
      oem_image_file: "KA_OEM_NEXON_2024.png",
      oem_image_available: true,
      target_distance_m: 1.50,
      target_width_m: 2.80,
      target_height_m: 1.68,
      requirements:
        "Vehicle positioned in bay, steering wheel centered, ignition ON (engine OFF). OEM calibration target verified for this profile.",
    },
    {
      id: "TATA-SAFARI-2024-IN",
      default_vin: "MAT631402R1C19408",
      vin_prefixes: ["MAT631"],
      manufacturer: "Tata Motors",
      model: "Safari",
      year: 2024,
      variant: "Accomplished+ Dark",
      camera_type: "Front Monocular (Bosch MPC3)",
      camera_position: "Upper Center Windshield",
      procedure: "STATIC-KA-SF24",
      software_version: "V51.10",
      app_version: "V1.00.024",
      diagnostic_path: "ADAS Calibration",
      oem_image_file: "KA_OEM_SAFARI_2024.png",
      oem_image_available: true,
      target_distance_m: 3.60,
      target_width_m: 2.80,
      target_height_m: 1.68,
      requirements:
        "Verify ride height and tire pressure (33 PSI). OEM calibration target verified for this profile.",
    },
    {
      id: "MAHINDRA-XUV700-2024-IN",
      default_vin: "MA1YU2WRXR6D11204",
      vin_prefixes: ["MA1"],
      manufacturer: "Mahindra",
      model: "XUV700",
      year: 2024,
      variant: "AX7 Luxury Pack",
      camera_type: "Front Smart Camera (Mobileye)",
      camera_position: "Upper Center Windshield",
      procedure: "STATIC-KA-XUV7",
      software_version: "V48.80",
      app_version: "V1.00.024",
      diagnostic_path: "ADAS Calibration",
      oem_image_file: "KA_OEM_XUV700_2024.png",
      oem_image_available: true,
      target_distance_m: 2.20,
      target_width_m: 2.80,
      target_height_m: 1.68,
      requirements:
        "Ensure windshield glass is clean in camera zone. OEM calibration target verified for this profile.",
    },
    {
      id: "HYUNDAI-CRETA-2024-IN",
      default_vin: "MALC381CLR1M82910",
      vin_prefixes: ["MAL"],
      manufacturer: "Hyundai",
      model: "Creta",
      year: 2024,
      variant: "SX(O) SmartSense",
      camera_type: "Front View Camera (Hyundai Mobis)",
      camera_position: "Upper Center Windshield",
      procedure: "STATIC-KA-CR24",
      software_version: "V47.12",
      app_version: "V1.00.024",
      diagnostic_path: "ADAS Calibration",
      oem_image_file: null,
      oem_image_available: false,
      target_distance_m: 2.00,
      target_width_m: 2.80,
      target_height_m: 1.68,
      requirements: "OEM target image not yet loaded on calibration workstation storage.",
    },
  ];

  const LOCAL_REPORTS_KEY = "ka_reports_v1";

  const appState = {
    currentStep: 1,
    step1Confirmed: false,
    selectedVehicle: null,
    vinText: "",
    repairShop: { ...DEFAULT_REPAIR_SHOP },
    checklist: {
      positioning_confirmed: false,
      visibility_confirmed: false,
      charuco_confirmed: false,
      warped_confirmed: false,
    },
    calibrationStage: "idle",
    activeReportId: null,
    reports: [],
    selectedReport: null,
    busyAction: false,
    modalOpen: false,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ---------------------------------------------------------------------------
  // Local Report Storage & Exporters (PDF / CSV / JSON)
  // ---------------------------------------------------------------------------

  function readReports() {
    try {
      const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeReports(reports) {
    try {
      localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(reports));
    } catch {
      // ignore storage quota errors
    }
  }

  function nextReportId(existing) {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    const prefix = `KA-${y}-${m}${d}-`;
    let seq = existing.filter((r) => String(r.id || "").startsWith(prefix)).length + 1;
    let candidate = `${prefix}${String(seq).padStart(4, "0")}`;
    const ids = new Set(existing.map((r) => r.id));
    while (ids.has(candidate)) {
      seq += 1;
      candidate = `${prefix}${String(seq).padStart(4, "0")}`;
    }
    return candidate;
  }

  function createAndSaveReport() {
    const existing = readReports();
    const id = nextReportId(existing);
    const now = new Date();
    const testTime = now.toISOString().replace("T", " ").slice(0, 19);
    const veh = appState.selectedVehicle || VEHICLES[0];
    const shop = { ...DEFAULT_REPAIR_SHOP, ...appState.repairShop, test_time: testTime };

    const report = {
      id,
      created_at: now.toISOString(),
      test_time: testTime,
      repair_shop: shop,
      vehicle_id: veh.id,
      manufacturer: veh.manufacturer,
      model: veh.model,
      year: veh.year,
      variant: veh.variant,
      vin: veh.vin || "",
      camera_type: veh.camera_type,
      camera_position: veh.camera_position,
      procedure_code: veh.procedure,
      software_version: veh.software_version || "V49.25",
      app_version: veh.app_version || "V1.00.024",
      diagnostic_path: veh.diagnostic_path || "ADAS Calibration",
      oem_image_file: veh.oem_image_file,
      bay_name: shop.shop_name,
      passed: true,
      status: "Success",
      pre_repair_systems_ok: [...DIAGNOSTIC_SYSTEMS_OK],
      post_repair_systems_ok: [...DIAGNOSTIC_SYSTEMS_OK],
      adas_scan_result: {
        system: "Frontview Camera - Windshield (FCW) -- Frontview Camera Learn",
        result: "Success",
        calibration_type: "Static Target Calibration",
      },
    };

    const updated = [report, ...existing];
    writeReports(updated);
    appState.reports = updated;
    appState.selectedReport = report;
    appState.activeReportId = id;
    return report;
  }

  function triggerBlobDownload(filename, data, mimeType) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function reportToCsv(r) {
    const shop = r.repair_shop || {};
    const scan = r.adas_scan_result || {};
    const rows = [
      ["field", "value"],
      ["report_id", r.id],
      ["test_time", r.test_time || ""],
      ["shop_name", shop.shop_name || ""],
      ["shop_address", shop.shop_address || ""],
      ["shop_zip", shop.shop_zip || ""],
      ["shop_phone", shop.shop_phone || ""],
      ["shop_email", shop.shop_email || ""],
      ["workstation_sn", shop.workstation_sn || ""],
      ["year", r.year],
      ["manufacturer", r.manufacturer],
      ["model", r.model],
      ["variant", r.variant || ""],
      ["vin", r.vin || ""],
      ["camera_type", r.camera_type || ""],
      ["software_version", r.software_version || ""],
      ["app_version", r.app_version || ""],
      ["diagnostic_path", r.diagnostic_path || ""],
      ["adas_scan_system", scan.system || ""],
      ["adas_scan_result", scan.result || r.status || "Success"],
      ["adas_calibration_type", scan.calibration_type || ""],
    ];
    return rows
      .map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
  }

  function sanitizePdfAscii(str) {
    return String(str ?? "")
      .replace(/[^\x20-\x7E]/g, "-")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function buildReportPdfBlob(r) {
    const shop = r.repair_shop || {};
    const scan = r.adas_scan_result || {};
    const preList = Array.isArray(r.pre_repair_systems_ok) && r.pre_repair_systems_ok.length
      ? r.pre_repair_systems_ok
      : DIAGNOSTIC_SYSTEMS_OK;
    const postList = Array.isArray(r.post_repair_systems_ok) && r.post_repair_systems_ok.length
      ? r.post_repair_systems_ok
      : DIAGNOSTIC_SYSTEMS_OK;

    const ops = [];
    const pageW = 595.28;
    const pageH = 841.89;
    const left = 40;
    const width = 515.28;
    let top = 34;

    const yOf = (t) => pageH - t;
    const addText = (x, t, font, size, rgb, txt) => {
      ops.push(`BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(2)} ${yOf(t).toFixed(2)} Tm (${sanitizePdfAscii(txt)}) Tj ET`);
    };
    const addRect = (x, t, w, h, rgb) => {
      ops.push(`${rgb} rg ${x.toFixed(2)} ${(yOf(t) - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    };
    const addLine = (x1, t1, x2, t2, rgb) => {
      ops.push(`${rgb} RG 0.6 w ${x1.toFixed(2)} ${yOf(t1).toFixed(2)} m ${x2.toFixed(2)} ${yOf(t2).toFixed(2)} l S`);
    };
    const addSectionBar = (title) => {
      addRect(left, top, width, 18, "0.898 0.906 0.922");
      const approxW = title.length * 4.8;
      addText(left + (width - approxW) / 2, top + 12.5, "F2", 9.5, "0.090 0.169 0.302", title);
      top += 28;
    };
    const addFieldLine = (label, value) => {
      addText(left + 6, top, "F2", 9, "0.090 0.169 0.302", label);
      addText(left + 165, top, "F1", 9, "0.180 0.235 0.330", value || "-");
      top += 14;
    };

    // Header
    addText(left + width - 54, top, "F1", 9, "0.392 0.455 0.545", "Post-Repair");
    top += 18;
    addText(left, top, "F3", 17, "0.090 0.169 0.302", "Vehicle Diagnostic Report");
    top += 12;

    // Dark banner
    addRect(left, top, width, 22, "0.090 0.169 0.302");
    addText(left + 10, top + 14.5, "F4", 9, "1 1 1", `Report ID: ${r.id}`);
    addText(left + width - 178, top + 14.5, "F2", 9, "1 1 1", "The Report is created by KNIGHTANGLE");
    top += 34;

    // Repair Shop
    addSectionBar("Repair Shop");
    addFieldLine("Shop Name:", shop.shop_name || r.bay_name);
    addFieldLine("Address:", shop.shop_address);
    addFieldLine("Zip Code:", shop.shop_zip);
    addFieldLine("Telephone:", shop.shop_phone);
    addFieldLine("Email:", shop.shop_email);
    addFieldLine("SN:", shop.workstation_sn);
    addFieldLine("Test Time:", r.test_time || shop.test_time);
    top += 8;

    // Vehicle Information
    addSectionBar("Vehicle Information");
    addFieldLine("Year:", String(r.year || "-"));
    addFieldLine("Make:", r.manufacturer);
    addFieldLine("Model:", `${r.model || ""}${r.variant ? ` (${r.variant})` : ""}`);
    addFieldLine("VIN:", r.vin);
    addFieldLine("ADAS Camera:", r.camera_type);
    addFieldLine("Vehicle Software Version:", r.software_version || "V49.25");
    addFieldLine("Diagnostic Application Version:", r.app_version || "V1.00.024");
    addFieldLine("Diagnostic path:", r.diagnostic_path || "ADAS Calibration");
    top += 8;

    // Pre-Repair System Fault Code
    addSectionBar("System fault code(Pre-Repair)");
    addText(left + 6, top, "F1", 9, "0.278 0.333 0.412", "The following systems are OK:");
    top += 15;
    for (const sysName of preList) {
      addText(left + 8, top, "F1", 8.8, "0.090 0.169 0.302", sysName);
      addText(left + width - 46, top, "F1", 8.8, "0.392 0.455 0.545", "No Fault");
      addLine(left, top + 4, left + width, top + 4, "0.930 0.945 0.965");
      top += 15;
    }
    top += 8;

    // Post-Repair System Fault Code
    addSectionBar("System fault code(Post-Repair)");
    addText(left + 6, top, "F1", 9, "0.278 0.333 0.412", "The following systems are OK:");
    top += 15;
    for (const sysName of postList) {
      addText(left + 8, top, "F1", 8.8, "0.090 0.169 0.302", sysName);
      addText(left + width - 46, top, "F1", 8.8, "0.392 0.455 0.545", "No Fault");
      addLine(left, top + 4, left + width, top + 4, "0.930 0.945 0.965");
      top += 15;
    }
    top += 8;

    // ADAS Diagnosis Result
    addSectionBar("ADAS diagnosis result(Diagnostic Scan)");
    addText(
      left + 8,
      top,
      "F1",
      8.8,
      "0.090 0.169 0.302",
      scan.system || "Frontview Camera - Windshield (FCW) -- Frontview Camera Learn"
    );
    addText(left + 325, top, "F2", 9, "0.086 0.639 0.416", scan.result || r.status || "Success");
    addText(left + 392, top, "F1", 8.8, "0.090 0.169 0.302", scan.calibration_type || "Static Target Calibration");
    addLine(left, top + 6, left + width, top + 6, "0.886 0.910 0.941");
    top += 42;

    // Sign-off lines
    addLine(left, top, left + 230, top, "0.796 0.835 0.882");
    addLine(left + 285, top, left + width, top, "0.796 0.835 0.882");
    addText(left, top + 12, "F1", 8.5, "0.278 0.333 0.412", "Technician Signature");
    addText(left + 285, top + 12, "F1", 8.5, "0.278 0.333 0.412", "Date / Service Stamp");

    const stream = ops.join("\n");
    const objects = [
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>\nendobj\n`,
      "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
      "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
      "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique >>\nendobj\n",
      "7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
      `8 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    ];

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (const obj of objects) {
      offsets.push(pdf.length);
      pdf += obj;
    }
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += "0000000000 65535 f \n";
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    return new Blob([pdf], { type: "application/pdf" });
  }

  // ---------------------------------------------------------------------------
  // Navigation & Step Locking
  // ---------------------------------------------------------------------------

  function isStepUnlocked(step) {
    if (step === 1) return true;
    const veh = appState.selectedVehicle;
    const hasValidVehicle = Boolean(veh && veh.oem_image_available);
    if (step === 2) return appState.step1Confirmed && hasValidVehicle;
    if (step === 3) {
      return appState.calibrationStage === "completed" || appState.reports.length > 0;
    }
    return false;
  }

  function goToStep(step) {
    if (!isStepUnlocked(step)) return;
    appState.currentStep = step;
    for (let s = 1; s <= 3; s++) {
      const view = $(`step-${s}-view`);
      if (view) view.hidden = s !== step;
    }
    if (step === 3) {
      loadReports(appState.activeReportId);
    }
  }

  function renderAll() {
    const veh = appState.selectedVehicle;
    if (veh) {
      const title = `${veh.manufacturer} ${veh.model} (${veh.year})`;
      $("topbar-vehicle-summary").textContent = title;
      if (veh.vin) {
        $("topbar-vin-sep").hidden = false;
        $("topbar-vin-summary").hidden = false;
        $("topbar-vin-summary").textContent = veh.vin;
      } else {
        $("topbar-vin-sep").hidden = true;
        $("topbar-vin-summary").hidden = true;
      }
    } else {
      $("topbar-vehicle-summary").textContent = "No Vehicle Selected";
      $("topbar-vin-sep").hidden = true;
      $("topbar-vin-summary").hidden = true;
    }

    syncInputFields();
    renderVehicleTable();
    renderVehicleSpecs();
    renderStep2();
    renderCalibrationModal();
  }

  function syncInputFields() {
    const shop = appState.repairShop || {};

    const syncVal = (id, val) => {
      const el = $(id);
      if (el && document.activeElement !== el && val !== undefined && val !== null) {
        el.value = String(val);
      }
    };

    syncVal("input-vin", appState.vinText || "");
    syncVal("input-shop-name", shop.shop_name || "");
    syncVal("input-shop-address", shop.shop_address || "");
    syncVal("input-shop-zip", shop.shop_zip || "");
    syncVal("input-shop-phone", shop.shop_phone || "");
    syncVal("input-shop-email", shop.shop_email || "");
    syncVal("input-workstation-sn", shop.workstation_sn || "");
  }

  // ---------------------------------------------------------------------------
  // Vehicle Selection
  // ---------------------------------------------------------------------------

  function populateMakeFilter() {
    const sel = $("vehicle-make-filter");
    if (!sel) return;
    const makes = Array.from(new Set(VEHICLES.map((v) => v.manufacturer))).sort();
    sel.innerHTML = `<option value="">All Makes</option>` +
      makes.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  }

  function renderVehicleTable() {
    const tbody = $("vehicle-table-body");
    if (!tbody) return;

    const q = ($("vehicle-search").value || "").trim().toLowerCase();
    const makeFilter = $("vehicle-make-filter").value || "";
    const selectedId = appState.selectedVehicle && appState.selectedVehicle.id;

    const filtered = VEHICLES.filter((v) => {
      if (makeFilter && v.manufacturer !== makeFilter) return false;
      if (!q) return true;
      const hay = `${v.manufacturer} ${v.model} ${v.year} ${v.variant} ${v.camera_type} ${v.procedure} ${v.id}`.toLowerCase();
      return hay.includes(q);
    });

    $("vehicle-count-label").textContent = `${filtered.length} of ${VEHICLES.length} profiles`;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:18px; color:var(--text-muted);">No matching vehicle profiles.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((v) => {
        const selected = v.id === selectedId;
        const targetBadge = v.oem_image_available
          ? `<span class="status-tag is-pass">Ready</span>`
          : `<span class="status-tag is-fail">Missing</span>`;
        return `
          <tr class="vehicle-row ${selected ? "is-selected" : ""}" data-vehicle-id="${escapeHtml(v.id)}" tabindex="0" role="radio" aria-checked="${selected ? "true" : "false"}">
            <td>
              <div class="vehicle-name">${escapeHtml(v.manufacturer)} ${escapeHtml(v.model)} (${escapeHtml(v.year)})</div>
              <div class="vehicle-sub">${escapeHtml(v.variant)}</div>
            </td>
            <td>
              <div>${escapeHtml(v.camera_type)}</div>
              <div class="vehicle-sub mono">${escapeHtml(v.procedure)}</div>
            </td>
            <td>${targetBadge}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".vehicle-row").forEach((row) => {
      const choose = () => selectVehicle(row.getAttribute("data-vehicle-id"));
      row.addEventListener("click", choose);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          choose();
        }
      });
    });
  }

  function renderVehicleSpecs() {
    const v = appState.selectedVehicle;
    const badge = $("step1-target-badge");
    const emptyBox = $("spec-empty-box");
    const kvList = $("spec-kv-list");
    const reqBox = $("spec-requirements-box");
    const missBox = $("spec-missing-box");
    const btn = $("confirm-vehicle-btn");
    const footerNote = $("step1-footer-note");

    if (!v) {
      $("spec-vehicle-title").textContent = "No Vehicle Selected";
      $("spec-vehicle-variant").textContent = "Enter a VIN or choose a profile from the directory";
      badge.className = "status-tag is-muted";
      badge.textContent = "No Vehicle Selected";
      emptyBox.hidden = false;
      kvList.hidden = true;
      reqBox.hidden = true;
      missBox.hidden = true;
      btn.disabled = true;
      footerNote.textContent = "Select a vehicle or enter VIN to continue";
      return;
    }

    emptyBox.hidden = true;
    kvList.hidden = false;

    $("spec-vehicle-title").textContent = `${v.manufacturer} ${v.model} (${v.year})`;
    $("spec-vehicle-variant").textContent = v.variant || "";
    $("spec-id").textContent = v.id || "--";
    $("spec-camera").textContent = v.camera_type || "--";
    $("spec-position").textContent = v.camera_position || "--";
    $("spec-procedure").textContent = v.procedure || "--";
    $("spec-distance").textContent = `${Number(v.target_distance_m || 0).toFixed(2)} m`;
    $("spec-screen-size").textContent = `${Number(v.target_width_m || 0).toFixed(2)} m × ${Number(v.target_height_m || 0).toFixed(2)} m`;
    $("spec-oem-image").textContent = v.oem_image_available ? "Verified" : "Not Stored";

    if (v.oem_image_available) {
      badge.className = "status-tag is-pass";
      badge.textContent = "OEM Target Ready";
      reqBox.hidden = false;
      $("spec-requirements-text").textContent = v.requirements || "";
      missBox.hidden = true;
      btn.disabled = false;
      footerNote.textContent = "OEM calibration target verified for this profile";
    } else {
      badge.className = "status-tag is-fail";
      badge.textContent = "OEM Target Missing";
      reqBox.hidden = true;
      missBox.hidden = false;
      btn.disabled = true;
      footerNote.textContent = "Calibration blocked: missing vehicle specific OEM target";
    }
  }

  function matchVehicleFromVin(vinRaw) {
    const vin = String(vinRaw || "").trim().toUpperCase();
    if (!vin) return null;

    const exact = VEHICLES.find((v) => v.default_vin.toUpperCase() === vin);
    if (exact) return exact;

    let best = null;
    let bestLen = 0;
    for (const v of VEHICLES) {
      for (const prefix of v.vin_prefixes || []) {
        if (vin.startsWith(prefix) && prefix.length > bestLen) {
          best = v;
          bestLen = prefix.length;
        }
      }
    }
    if (best) return best;

    return VEHICLES.find((v) => vin.includes(v.model.toUpperCase()) || vin.includes(v.manufacturer.toUpperCase())) || null;
  }

  function onVinInput() {
    const raw = ($("input-vin").value || "").trim().toUpperCase();
    appState.vinText = raw;

    if (!raw) {
      appState.selectedVehicle = null;
      renderAll();
      return;
    }

    const matched = matchVehicleFromVin(raw);
    if (matched) {
      appState.selectedVehicle = { ...matched, vin: raw };
    } else if (appState.selectedVehicle) {
      appState.selectedVehicle.vin = raw;
    }
    renderAll();
  }

  function saveSessionMeta() {
    const rawVin = ($("input-vin").value || "").trim().toUpperCase();
    appState.vinText = rawVin;
    if (appState.selectedVehicle) {
      appState.selectedVehicle.vin = rawVin;
    }
    const fields = [
      ["shop_name", "input-shop-name"],
      ["shop_address", "input-shop-address"],
      ["shop_zip", "input-shop-zip"],
      ["shop_phone", "input-shop-phone"],
      ["shop_email", "input-shop-email"],
      ["workstation_sn", "input-workstation-sn"],
    ];
    for (const [key, id] of fields) {
      const val = ($(id).value || "").trim();
      if (val) appState.repairShop[key] = val;
    }
    renderAll();
  }

  function selectVehicle(vehicleId) {
    const found = VEHICLES.find((v) => v.id === vehicleId);
    if (!found) return;
    appState.vinText = found.default_vin;
    appState.selectedVehicle = { ...found, vin: found.default_vin };
    $("input-vin").value = found.default_vin;
    saveSessionMeta();
  }

  function confirmVehicleAndContinue() {
    const v = appState.selectedVehicle;
    if (!v || !v.oem_image_available) return;
    saveSessionMeta();
    appState.step1Confirmed = true;
    goToStep(2);
  }

  // ---------------------------------------------------------------------------
  // Hardware Positioning & Popup Calibration Flow
  // ---------------------------------------------------------------------------

  function renderStep2() {
    const posChecked = Boolean(appState.checklist.positioning_confirmed);
    const visChecked = Boolean(appState.checklist.visibility_confirmed);

    if ($("chk-positioning").checked !== posChecked) $("chk-positioning").checked = posChecked;
    if ($("chk-visibility").checked !== visChecked) $("chk-visibility").checked = visChecked;

    const ready = posChecked && visChecked;
    const tag = $("step2-status-tag");
    if (ready) {
      tag.className = "status-tag is-pass";
      tag.textContent = "Ready to Calibrate";
    } else {
      tag.className = "status-tag is-warn";
      tag.textContent = "Technician Check Pending";
    }
    $("begin-calibration-btn").disabled = !ready || appState.busyAction;
  }

  function updateChecklist() {
    appState.checklist.positioning_confirmed = $("chk-positioning").checked;
    appState.checklist.visibility_confirmed = $("chk-visibility").checked;
    renderStep2();
  }

  function openCalibrationModal() {
    appState.modalOpen = true;
    $("cal-modal").hidden = false;
    renderCalibrationModal();
  }

  function closeCalibrationModal() {
    if (appState.busyAction) return;
    appState.modalOpen = false;
    $("cal-modal").hidden = true;
  }

  function renderCalibrationModal() {
    const modal = $("cal-modal");
    if (!modal || !appState.modalOpen) return;

    const stage = appState.calibrationStage;
    const veh = appState.selectedVehicle;
    const vehLabel = veh ? `${veh.manufacturer} ${veh.model} (${veh.year})` : "selected vehicle";
    const distStr = `${Number((veh && veh.target_distance_m) || 1.5).toFixed(2)} m`;

    const dot = $("cal-modal-dot");
    const titleEl = $("cal-modal-title");
    const busyView = $("modal-busy-view");
    const promptView = $("modal-prompt-view");
    const successView = $("modal-success-view");
    const footer = $("modal-footer");
    const cancelBtn = $("cal-modal-cancel");
    const actionBtn = $("cal-modal-action");
    const closeBtn = $("cal-modal-close");

    busyView.hidden = true;
    promptView.hidden = true;
    successView.hidden = true;
    dot.className = "modal-status-dot";

    if (stage === "scanning_b1") {
      titleEl.textContent = "Calibration Scan";
      busyView.hidden = false;
      $("modal-busy-title").textContent = "Calibration scan in progress...";
      $("modal-busy-desc").textContent = "Isolating module mounting offset and preparing the reference camera stream.";
      footer.hidden = true;
      closeBtn.hidden = true;
      return;
    }

    if (stage === "awaiting_charuco_confirm") {
      dot.classList.add("is-warn");
      titleEl.textContent = "Confirm Calibration Board";
      promptView.hidden = false;
      $("modal-prompt-title").textContent = "Scan complete: Module alignment applied.";
      $("modal-prompt-body").textContent =
        `The mounting offset has been isolated and applied to the reference camera. Check the calibration monitor, confirm that the ChArUco board is displayed, and ensure the distance between the ChArUco board display and the front of the car is ${distStr} (${vehLabel} specification).`;
      footer.hidden = false;
      closeBtn.hidden = false;
      cancelBtn.hidden = false;
      actionBtn.textContent = "Confirm ChArUco Displayed";
      actionBtn.disabled = appState.busyAction;
      return;
    }

    if (stage === "warping_oem") {
      titleEl.textContent = "Preparing OEM Target";
      busyView.hidden = false;
      $("modal-busy-title").textContent = "Preparing calibration target...";
      $("modal-busy-desc").textContent = `Measuring bay alignment and warping the OEM calibration target for ${vehLabel}.`;
      footer.hidden = true;
      closeBtn.hidden = true;
      return;
    }

    if (stage === "awaiting_warped_confirm") {
      dot.classList.add("is-warn");
      titleEl.textContent = "Confirm Warped Image & Start Calibration";
      promptView.hidden = false;
      $("modal-prompt-title").textContent = "Inverse warping complete.";
      $("modal-prompt-body").textContent =
        `The corrected OEM calibration image is now shown on the monitor. Confirm that the warped image is displayed properly and ensure the distance between the display and the front of the car remains ${distStr} before starting ADAS calibration.`;
      footer.hidden = false;
      closeBtn.hidden = false;
      cancelBtn.hidden = false;
      actionBtn.textContent = "Confirm & Start ADAS Calibration";
      actionBtn.disabled = appState.busyAction;
      return;
    }

    if (stage === "running_calibration") {
      titleEl.textContent = "ADAS Calibration";
      busyView.hidden = false;
      $("modal-busy-title").textContent = "Calibration in progress...";
      $("modal-busy-desc").textContent = `Running front ADAS camera calibration routine for ${vehLabel}.`;
      footer.hidden = true;
      closeBtn.hidden = true;
      return;
    }

    if (stage === "completed") {
      dot.classList.add("is-pass");
      titleEl.textContent = "Calibration Complete";
      successView.hidden = false;
      $("modal-success-desc").textContent =
        `Front ADAS camera calibration for ${vehLabel} succeeded. Click OK to open the diagnostic report.`;
      footer.hidden = false;
      closeBtn.hidden = false;
      cancelBtn.hidden = true;
      actionBtn.textContent = "OK";
      actionBtn.disabled = appState.busyAction;
      return;
    }

    titleEl.textContent = "Start Calibration";
    promptView.hidden = false;
    $("modal-prompt-title").textContent = "Ready to begin calibration.";
    $("modal-prompt-body").textContent = "Click Start Scan to begin the calibration sequence.";
    footer.hidden = false;
    closeBtn.hidden = false;
    cancelBtn.hidden = false;
    actionBtn.textContent = "Start Scan";
    actionBtn.disabled = appState.busyAction;
  }

  async function runStage(stage) {
    if (appState.busyAction) return;
    appState.busyAction = true;
    renderStep2();
    try {
      if (stage === "scan_b1") {
        appState.calibrationStage = "scanning_b1";
        renderCalibrationModal();
        await sleep(4500);
        appState.calibrationStage = "awaiting_charuco_confirm";
      } else if (stage === "confirm_charuco") {
        appState.checklist.charuco_confirmed = true;
        appState.calibrationStage = "warping_oem";
        renderCalibrationModal();
        await sleep(4500);
        appState.calibrationStage = "awaiting_warped_confirm";
      } else if (stage === "confirm_warped") {
        appState.checklist.warped_confirmed = true;
        appState.calibrationStage = "running_calibration";
        renderCalibrationModal();
        await sleep(7000);
        appState.calibrationStage = "completed";
        createAndSaveReport();
      }
    } finally {
      appState.busyAction = false;
      renderAll();
    }
  }

  async function beginCalibrationFromStep2() {
    if (!$("chk-positioning").checked || !$("chk-visibility").checked) return;
    openCalibrationModal();
    await runStage("scan_b1");
  }

  async function handleModalPrimaryAction() {
    const stage = appState.calibrationStage;
    if (stage === "idle") {
      await runStage("scan_b1");
    } else if (stage === "awaiting_charuco_confirm") {
      await runStage("confirm_charuco");
    } else if (stage === "awaiting_warped_confirm") {
      await runStage("confirm_warped");
    } else if (stage === "completed") {
      handleCalibrationOk();
    }
  }

  function handleCalibrationOk() {
    if (!appState.activeReportId) {
      createAndSaveReport();
    }
    appState.modalOpen = false;
    $("cal-modal").hidden = true;
    loadReports(appState.activeReportId);
    goToStep(3);
  }

  // ---------------------------------------------------------------------------
  // Vehicle Diagnostic Report
  // ---------------------------------------------------------------------------

  function loadReports(preferId = null) {
    appState.reports = readReports();
    const desiredId = preferId || (appState.selectedReport && appState.selectedReport.id) || appState.activeReportId;
    let match = appState.reports.find((r) => r.id === desiredId);
    if (!match && appState.reports.length > 0) {
      match = appState.reports[0];
    }
    appState.selectedReport = match || null;
    renderSelectedReport();
  }

  function renderSystemsRows(tbodyId, systems) {
    const tbody = $(tbodyId);
    if (!tbody) return;
    const list = Array.isArray(systems) && systems.length > 0 ? systems : DIAGNOSTIC_SYSTEMS_OK;
    tbody.innerHTML = list
      .map(
        (name) => `
          <tr>
            <td>${escapeHtml(name)}</td>
            <td style="width: 110px; text-align: right; color: var(--text-muted);">No Fault</td>
          </tr>
        `
      )
      .join("");
  }

  function renderSelectedReport() {
    const r = appState.selectedReport;
    const has = Boolean(r);
    $("btn-export-csv").disabled = !has;
    $("btn-export-json").disabled = !has;
    $("btn-print-report").disabled = !has;
    $("btn-download-pdf").disabled = !has;

    if (!r) {
      $("rep-banner-id").textContent = "Report ID: —";
      $("rep-shop-name").textContent = "—";
      $("rep-shop-address").textContent = "—";
      $("rep-shop-zip").textContent = "—";
      $("rep-shop-phone").textContent = "—";
      $("rep-shop-email").textContent = "—";
      $("rep-sn").textContent = "—";
      $("rep-test-time").textContent = "—";
      $("rep-year").textContent = "—";
      $("rep-make").textContent = "—";
      $("rep-model").textContent = "—";
      $("rep-vin").textContent = "—";
      $("rep-camera").textContent = "—";
      $("rep-sw-ver").textContent = "—";
      $("rep-app-ver").textContent = "—";
      $("rep-diag-path").textContent = "ADAS Calibration";
      renderSystemsRows("rep-pre-systems", []);
      renderSystemsRows("rep-post-systems", []);
      return;
    }

    const shop = r.repair_shop || {};
    const scan = r.adas_scan_result || {};

    $("rep-banner-id").textContent = `Report ID: ${r.id}`;
    $("rep-shop-name").textContent = shop.shop_name || r.bay_name || "—";
    $("rep-shop-address").textContent = shop.shop_address || "—";
    $("rep-shop-zip").textContent = shop.shop_zip || "—";
    $("rep-shop-phone").textContent = shop.shop_phone || "—";
    $("rep-shop-email").textContent = shop.shop_email || "—";
    $("rep-sn").textContent = shop.workstation_sn || "—";
    $("rep-test-time").textContent = r.test_time || shop.test_time || "—";

    $("rep-year").textContent = String(r.year || "—");
    $("rep-make").textContent = r.manufacturer || "—";
    $("rep-model").textContent = `${r.model || ""} ${r.variant ? `(${r.variant})` : ""}`.trim();
    $("rep-vin").textContent = r.vin || "—";
    $("rep-camera").textContent = r.camera_type || "Front ADAS Camera";
    $("rep-sw-ver").textContent = r.software_version || "V49.25";
    $("rep-app-ver").textContent = r.app_version || "V1.00.024";
    $("rep-diag-path").textContent = r.diagnostic_path || "ADAS Calibration";

    renderSystemsRows("rep-pre-systems", r.pre_repair_systems_ok);
    renderSystemsRows("rep-post-systems", r.post_repair_systems_ok);

    $("rep-scan-system").textContent =
      scan.system || "Frontview Camera - Windshield (FCW) -- Frontview Camera Learn";
    const resultEl = $("rep-scan-result");
    resultEl.textContent = scan.result || r.status || "Success";
    resultEl.className = r.passed ? "report-result-ok" : "status-tag is-fail";
    $("rep-scan-type").textContent = scan.calibration_type || "Static Target Calibration";
  }

  function exportSelectedReport(format) {
    const r = appState.selectedReport;
    if (!r) return;
    if (format === "pdf") {
      const pdfBlob = buildReportPdfBlob(r);
      triggerBlobDownload(`${r.id}.pdf`, pdfBlob, "application/pdf");
    } else if (format === "csv") {
      triggerBlobDownload(`${r.id}.csv`, reportToCsv(r), "text/csv;charset=utf-8");
    } else if (format === "json") {
      triggerBlobDownload(`${r.id}.json`, JSON.stringify(r, null, 2), "application/json");
    }
  }

  function restartProcedure() {
    appState.modalOpen = false;
    $("cal-modal").hidden = true;
    appState.step1Confirmed = false;
    appState.selectedVehicle = null;
    appState.vinText = "";
    appState.checklist = {
      positioning_confirmed: false,
      visibility_confirmed: false,
      charuco_confirmed: false,
      warped_confirmed: false,
    };
    appState.calibrationStage = "idle";
    appState.activeReportId = null;
    renderAll();
    goToStep(1);
  }

  // ---------------------------------------------------------------------------
  // Event Binding & Boot
  // ---------------------------------------------------------------------------

  function bindEvents() {
    $("btn-dismiss-notice").addEventListener("click", () => {
      const strip = $("action-notice-strip");
      if (strip) strip.hidden = true;
    });
    $("restart-session-btn").addEventListener("click", restartProcedure);

    $("vehicle-search").addEventListener("input", renderVehicleTable);
    $("vehicle-make-filter").addEventListener("change", renderVehicleTable);

    $("input-vin").addEventListener("input", onVinInput);
    $("input-vin").addEventListener("change", saveSessionMeta);

    [
      "input-shop-name",
      "input-shop-address",
      "input-shop-zip",
      "input-shop-phone",
      "input-shop-email",
      "input-workstation-sn",
    ].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener("change", saveSessionMeta);
    });

    $("confirm-vehicle-btn").addEventListener("click", confirmVehicleAndContinue);

    $("chk-positioning").addEventListener("change", updateChecklist);
    $("chk-visibility").addEventListener("change", updateChecklist);
    $("step2-back-btn").addEventListener("click", () => goToStep(1));
    $("begin-calibration-btn").addEventListener("click", beginCalibrationFromStep2);

    $("cal-modal-close").addEventListener("click", closeCalibrationModal);
    $("cal-modal-cancel").addEventListener("click", closeCalibrationModal);
    $("cal-modal-action").addEventListener("click", handleModalPrimaryAction);

    $("btn-new-calibration").addEventListener("click", restartProcedure);
    $("btn-export-csv").addEventListener("click", () => exportSelectedReport("csv"));
    $("btn-export-json").addEventListener("click", () => exportSelectedReport("json"));
    $("btn-print-report").addEventListener("click", () => window.print());
    $("btn-download-pdf").addEventListener("click", () => exportSelectedReport("pdf"));
  }

  function init() {
    bindEvents();
    populateMakeFilter();
    loadReports();
    renderAll();
  }

  // Expose PDF builder for verification if needed
  window.__knightangleBuildPdf = buildReportPdfBlob;

  init();
})();
