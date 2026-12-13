if (
  location.href === "https://schoolauto-omega.vercel.app/" &&
  document.getElementById("stageJobs")
) {
  document.getElementById("publisherReady").hidden = false;
  document.getElementById("notInstalled").hidden = true;
  document.addEventListener("click", (e) => {
    if (e.isTrusted && e.target.id === "sync")
      chrome.runtime.sendMessage("sync");
    if (
      e.isTrusted &&
      e.target.id === "stageJobs" &&
      document.querySelector("#assign:not([hidden])")?.dataset.jobs
    )
      chrome.runtime.sendMessage("review");
  });
}
