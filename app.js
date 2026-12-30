
/****************************************************
 * QR ATTENDANCE FRONTEND
 ****************************************************/

let accessToken = null;
let tokenClient = null;

let scanner = null;
let cameras = [];
let cameraIndex = 0;

let scanning = false;
let busy = false;

let currentQrPayload = null;
let currentEmployee = null;

let lastQr = "";
let lastQrTime = 0;


/****************************************************
 * INITIALIZATION
 ****************************************************/

document.addEventListener("DOMContentLoaded", () => {

  updateClock();

  setInterval(updateClock, 1000);

  document.getElementById("loginButton")
    .addEventListener("click", login);

  document.getElementById("startButton")
    .addEventListener("click", startScanner);

  document.getElementById("switchButton")
    .addEventListener("click", switchCamera);

  document.getElementById("confirmButton")
    .addEventListener("click", confirmAttendance);

  document.getElementById("cancelButton")
    .addEventListener("click", cancelVerification);

  document.getElementById("refreshReport")
    .addEventListener("click", loadReport);

  initializeGoogleAuth();

});


/****************************************************
 * CLOCK
 ****************************************************/

function updateClock() {

  document.getElementById("clock")
    .textContent = new Date().toLocaleTimeString(
      "en-PH",
      {
        timeZone: "Asia/Manila",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }
    );

}


/****************************************************
 * GOOGLE OAUTH
 ****************************************************/

function initializeGoogleAuth() {

  const waitForGoogle = setInterval(() => {

    if (
      !window.google ||
      !google.accounts ||
      !google.accounts.oauth2
    ) return;

    clearInterval(waitForGoogle);

    tokenClient =
      google.accounts.oauth2.initTokenClient({

        client_id: APP_CONFIG.GOOGLE_CLIENT_ID,

        scope: [
          "https://www.googleapis.com/auth/spreadsheets",
          "https://www.googleapis.com/auth/userinfo.email"
        ].join(" "),

        callback: async (response) => {

          if (response.error) {

            document.getElementById(
              "loginStatus"
            ).textContent = response.error;

            return;

          }

          accessToken = response.access_token;

          try {

            await apiCall("ping");

            document.getElementById(
              "loginPanel"
            ).classList.add("hidden");

            document.getElementById(
              "kioskPanel"
            ).classList.remove("hidden");

            await loadReport();

            Swal.fire({

              icon: "success",

              title: "Kiosk Connected",

              text: "Attendance backend connected successfully.",

              timer: 1800,

              showConfirmButton: false

            });

          } catch (error) {

            accessToken = null;

            document.getElementById(
              "loginStatus"
            ).textContent = error.message;

            Swal.fire(
              "Authentication Failed",
              error.message,
              "error"
            );

          }

        }

      });

  }, 200);

}


function login() {

  if (!tokenClient) {

    Swal.fire(
      "Please Wait",
      "Google authentication is initializing.",
      "info"
    );

    return;

  }

  tokenClient.requestAccessToken({
    prompt: ""
  });

}


/****************************************************
 * SECURE APPS SCRIPT API
 ****************************************************/

async function apiCall(action, payload = {}) {

  if (!accessToken) {

    throw new Error(
      "Please connect the authorized Google account."
    );

  }

  const url =
    APP_CONFIG.API_URL +
    encodeURIComponent(APP_CONFIG.SCRIPT_ID) +
    ":run";

  const response = await fetch(url, {

    method: "POST",

    headers: {

      "Authorization": "Bearer " + accessToken,

      "Content-Type": "application/json"

    },

    body: JSON.stringify({

      function: "api",

      parameters: [
        action,
        payload
      ]

    })

  });

  const result = await response.json();

  if (!response.ok) {

    if (response.status === 401 ||
        response.status === 403) {

      accessToken = null;

    }

    throw new Error(
      result.error?.message ||
      "Google API request failed."
    );

  }

  if (result.error) {

    throw new Error(
      result.error.message ||
      "Apps Script execution failed."
    );

  }

  const data = result.response?.result;

  if (!data) {

    throw new Error(
      "The backend returned an empty response."
    );

  }

  if (!data.success) {

    throw new Error(
      data.message || "Request failed."
    );

  }

  return data;

}


/****************************************************
 * CAMERA INITIALIZATION
 ****************************************************/

async function startScanner() {

  if (scanning || busy) return;

  try {

    if (
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {

      throw new Error(
        "Camera access is unavailable. Open the GitHub Pages HTTPS URL."
      );

    }

    scanner = scanner || new Html5Qrcode("reader");

    cameras = await Html5Qrcode.getCameras();

    if (!cameras.length) {

      throw new Error("No camera detected.");

    }

    cameraIndex = Math.min(
      cameraIndex,
      cameras.length - 1
    );

    await scanner.start(

      cameras[cameraIndex].id,

      {

        fps: 10,

        qrbox: {
          width: 250,
          height: 250
        },

        aspectRatio: 1

      },

      onScanSuccess,

      () => {}

    );

    scanning = true;

    setScanStatus(
      "Camera active. Ready to scan."
    );

  } catch (error) {

    console.error("Camera error:", error);

    Swal.fire(
      "Camera Error",
      error.message,
      "error"
    );

    setScanStatus(error.message);

  }

}


/****************************************************
 * STOP CAMERA
 ****************************************************/

async function stopScanner() {

  if (!scanner || !scanning) return;

  try {

    await scanner.stop();

    scanning = false;

  } catch (error) {

    console.error(error);

  }

}


/****************************************************
 * SWITCH CAMERA
 ****************************************************/

async function switchCamera() {

  if (!cameras.length) {

    await startScanner();

    return;

  }

  await stopScanner();

  cameraIndex =
    (cameraIndex + 1) % cameras.length;

  await startScanner();

}


/****************************************************
 * QR SUCCESS
 ****************************************************/

async function onScanSuccess(qrPayload) {

  if (busy) return;

  const now = Date.now();

  if (
    qrPayload === lastQr &&
    now - lastQrTime < 3000
  ) return;

  busy = true;

  lastQr = qrPayload;

  lastQrTime = now;

  currentQrPayload = qrPayload;

  await stopScanner();

  setScanStatus("Verifying employee QR code...");

  try {

    const response = await apiCall(
      "lookupEmployee",
      {
        qrPayload: qrPayload
      }
    );

    currentEmployee = response.employee;

    showEmployee(response.employee);

  } catch (error) {

    showError(error.message);

  }

}


/****************************************************
 * EMPLOYEE PROFILE
 ****************************************************/

function showEmployee(employee) {

  document.getElementById(
    "emptyState"
  ).classList.add("hidden");

  document.getElementById(
    "successPanel"
  ).classList.add("hidden");

  document.getElementById(
    "employeePanel"
  ).classList.remove("hidden");

  document.getElementById(
    "employeeName"
  ).textContent = employee.fullName;

  document.getElementById(
    "employeeDepartment"
  ).textContent = employee.department;

  document.getElementById(
    "employeeId"
  ).textContent = "ID: " + employee.employeeId;

  const photo = document.getElementById(
    "employeePhoto"
  );

  photo.onerror = () => {

    showError(
      "Employee photo could not be loaded. Attendance cannot proceed."
    );

  };

  photo.src = employee.photoUrl;

  setScanStatus(
    "Verify employee identity before confirming."
  );

}


/****************************************************
 * CONFIRM ATTENDANCE
 ****************************************************/

async function confirmAttendance() {

  if (!currentEmployee || !currentQrPayload) return;

  const photo = document.getElementById(
    "employeePhoto"
  );

  if (
    !photo.complete ||
    !photo.naturalWidth
  ) {

    Swal.fire(
      "Photo Unavailable",
      "Employee photo must load before attendance confirmation.",
      "error"
    );

    return;

  }

  const button = document.getElementById(
    "confirmButton"
  );

  const confirmation = await Swal.fire({

    title: "Confirm Employee Identity?",

    html: `
      Confirm that the employee physically
      presenting this QR code matches
      the registered photograph.
    `,

    icon: "question",

    showCancelButton: true,

    confirmButtonText: "YES, CONFIRM",

    cancelButtonText: "CANCEL",

    confirmButtonColor: "#16a34a"

  });

  if (!confirmation.isConfirmed) return;

  button.disabled = true;

  button.textContent = "RECORDING...";

  try {

    const response = await apiCall(
      "confirmAttendance",
      {

        qrPayload: currentQrPayload,

        photoConfirmed: true

      }
    );

    showSuccess(response.transaction);

    await loadReport();

  } catch (error) {

    showError(error.message);

  } finally {

    button.disabled = false;

    button.innerHTML =
      '<i class="bi bi-check-circle"></i> CONFIRM ATTENDANCE';

  }

}


/****************************************************
 * SUCCESS
 ****************************************************/

function showSuccess(transaction) {

  document.getElementById(
    "employeePanel"
  ).classList.add("hidden");

  document.getElementById(
    "emptyState"
  ).classList.add("hidden");

  document.getElementById(
    "successPanel"
  ).classList.remove("hidden");

  document.getElementById(
    "successTitle"
  ).textContent =
    transaction.type === "TIME IN"
      ? "Welcome!"
      : "Goodbye!";

  document.getElementById(
    "successName"
  ).textContent = transaction.fullName;

  document.getElementById(
    "successType"
  ).textContent = transaction.type;

  document.getElementById(
    "successTime"
  ).textContent =
    transaction.date + " | " + transaction.time;

  Swal.fire({

    icon: "success",

    title: transaction.type + " SUCCESSFUL",

    text: transaction.fullName,

    timer: 1800,

    showConfirmButton: false

  });

  currentQrPayload = null;

  currentEmployee = null;

  busy = true;

  setScanStatus("Attendance recorded successfully.");

  setTimeout(resetScanner, 3000);

}


/****************************************************
 * REPORT
 ****************************************************/

async function loadReport() {

  try {

    const response = await apiCall(
      "todayReport"
    );

    const body = document.getElementById(
      "reportBody"
    );

    body.replaceChildren();

    if (!response.records.length) {

      const tr = document.createElement("tr");

      const td = document.createElement("td");

      td.colSpan = 4;

      td.textContent = "No attendance records.";

      tr.appendChild(td);

      body.appendChild(tr);

      return;

    }

    response.records.forEach(record => {

      const tr = document.createElement("tr");

      [
        record.fullName,
        record.department,
        record.time,
        record.type
      ].forEach(value => {

        const td = document.createElement("td");

        td.textContent = value;

        tr.appendChild(td);

      });

      body.appendChild(tr);

    });

  } catch (error) {

    console.error("Report error:", error);

  }

}


/****************************************************
 * CANCEL
 ****************************************************/

async function cancelVerification() {

  currentQrPayload = null;

  currentEmployee = null;

  busy = false;

  document.getElementById(
    "employeePanel"
  ).classList.add("hidden");

  document.getElementById(
    "successPanel"
  ).classList.add("hidden");

  document.getElementById(
    "emptyState"
  ).classList.remove("hidden");

  await startScanner();

}


/****************************************************
 * RESET
 ****************************************************/

async function resetScanner() {

  document.getElementById(
    "successPanel"
  ).classList.add("hidden");

  document.getElementById(
    "employeePanel"
  ).classList.add("hidden");

  document.getElementById(
    "emptyState"
  ).classList.remove("hidden");

  busy = false;

  lastQr = "";

  await startScanner();

}


/****************************************************
 * ERROR
 ****************************************************/

function showError(message) {

  currentQrPayload = null;

  currentEmployee = null;

  busy = false;

  document.getElementById(
    "employeePanel"
  ).classList.add("hidden");

  document.getElementById(
    "successPanel"
  ).classList.add("hidden");

  document.getElementById(
    "emptyState"
  ).classList.remove("hidden");

  setScanStatus(message);

  Swal.fire({

    icon: "error",

    title: "Attendance Error",

    text: message,

    confirmButtonColor: "#2563eb"

  }).then(() => {

    startScanner();

  });

}


function setScanStatus(message) {

  document.getElementById(
    "scanStatus"
  ).textContent = message;

}
