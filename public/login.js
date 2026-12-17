const form = document.querySelector("#login-form");
const password = document.querySelector("#password");
const status = document.querySelector("#login-status");
const button = document.querySelector("#login-button");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  status.textContent = "Verificando...";

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: password.value }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Nao foi possivel entrar.");
    window.location.assign("/");
  } catch (error) {
    status.textContent = error.message;
    password.value = "";
    password.focus();
  } finally {
    button.disabled = false;
  }
});
