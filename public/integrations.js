const status = document.querySelector("#integration-status");

document.querySelectorAll("[data-connect]").forEach((button) => {
  button.addEventListener("click", async () => {
    const platform = button.dataset.connect;
    const response = await fetch(`/api/integrations/${platform}`);
    const data = await response.json();
    status.textContent = data.message;

    if (data.configured) {
      window.location.href = data.url;
    } else {
      button.textContent = "Precisará configurar";
    }
  });
});
