const status = document.querySelector("#integration-status");

document.querySelectorAll("[data-connect]").forEach((button) => {
  button.addEventListener("click", async () => {
    const platform = button.dataset.connect;
    button.disabled = true;
    status.textContent = `Consultando ${platform}...`;
    try {
      const response = await fetch(`/api/integrations/${platform}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Nao foi possivel consultar.");
      status.textContent = data.message;

      if (data.configured) {
        window.location.href = data.url;
      } else {
        button.textContent = "Precisará configurar";
      }
    } catch (error) {
      status.textContent = error.message;
      button.textContent = "Tentar novamente";
    } finally {
      button.disabled = false;
    }
  });
});
