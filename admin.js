
let adminToken = null;
let adminTokenClient = null;

document.addEventListener("DOMContentLoaded", () => {

  document.getElementById("loginButton")
    .addEventListener("click", loginAdmin);

  document.getElementById("employeeForm")
    .addEventListener("submit", registerNewEmployee);

  document.getElementById("refreshEmployees")
    .addEventListener("click", loadEmployees);

  const wait = setInterval(() => {

    if (!window.google?.accounts?.oauth2) return;

    clearInterval(wait);

    adminTokenClient =
      google.accounts.oauth2.initTokenClient({

        client_id: APP_CONFIG.GOOGLE_CLIENT_ID,

        scope: [
          "https://www.googleapis.com/auth/spreadsheets",
          "https://www.googleapis.com/auth/userinfo.email"
        ].join(" "),

        callback: async response => {

          if (response.error) {
            throw new Error(response.error);
          }

          adminToken = response.access_token;

          try {

            await adminApi("adminPing");

            // The admin email is checked again by
            // registerEmployee/listEmployees on the server.
            document.getElementById("loginPanel")
              .classList.add("hidden");

            document.getElementById("adminPanel")
              .classList.remove("hidden");

            await loadEmployees();

          } catch (error) {

            adminToken = null;

            Swal.fire("Access Denied", error.message, "error");

          }

        }

      });

  }, 200);

});


function loginAdmin() {

  adminTokenClient?.requestAccessToken({
    prompt: ""
  });

}


async function adminApi(action, payload = {}) {

  if (!adminToken) {
    throw new Error("Administrator authentication required.");
  }

  const response = await fetch(
    APP_CONFIG.API_URL +
    encodeURIComponent(APP_CONFIG.SCRIPT_ID) +
    ":run",
    {
      method: "POST",

      headers: {
        Authorization: "Bearer " + adminToken,
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        function: "api",
        parameters: [action, payload]
      })
    }
  );

  const result = await response.json();

  if (!response.ok || result.error) {

    throw new Error(
      result.error?.message || "API request failed."
    );

  }

  const data = result.response?.result;

  if (!data?.success) {
    throw new Error(data?.message || "Operation failed.");
  }

  return data;

}


async function registerNewEmployee(event) {

  event.preventDefault();

  try {

    const result = await adminApi(
      "registerEmployee",
      {
        employeeId: document.getElementById("employeeId").value,
        fullName: document.getElementById("fullName").value,
        department: document.getElementById("department").value,
        photoUrl: document.getElementById("photoUrl").value
      }
    );

    document.getElementById("employeeForm").reset();

    Swal.fire(
      "Employee Registered",
      "QR token generated successfully.",
      "success"
    );

    await loadEmployees();

  } catch (error) {

    Swal.fire("Registration Failed", error.message, "error");

  }

}


async function loadEmployees() {

  try {

    const result = await adminApi("listEmployees");

    const container = document.getElementById("employeeList");

    container.replaceChildren();

    result.employees
      .filter(employee => employee.status === "ACTIVE")
      .forEach(employee => {

        const card = document.createElement("div");

        card.className = "panel qr-card";

        const name = document.createElement("h3");
        name.textContent = employee.fullName;

        const department = document.createElement("p");
        department.textContent = employee.department;

        const id = document.createElement("p");
        id.textContent = "ID: " + employee.employeeId;

        const qr = document.createElement("div");
        qr.style.display = "flex";
        qr.style.justifyContent = "center";

        card.append(name, department, id, qr);

        container.appendChild(card);

        new QRCode(qr, {
          text: employee.qrPayload,
          width: 150,
          height: 150,
          correctLevel: QRCode.CorrectLevel.H
        });

      });

  } catch (error) {

    Swal.fire("Unable to Load Employees", error.message, "error");

  }

}
