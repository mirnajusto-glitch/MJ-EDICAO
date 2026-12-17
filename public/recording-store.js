(() => {
  const databaseName = "mj-estudio";
  const recordingStore = "recordings";
  const backgroundStore = "backgrounds";
  const musicStore = "music";

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 3);
      request.addEventListener("upgradeneeded", () => {
        if (!request.result.objectStoreNames.contains(recordingStore)) {
          request.result.createObjectStore(recordingStore);
        }
        if (!request.result.objectStoreNames.contains(backgroundStore)) {
          request.result.createObjectStore(backgroundStore);
        }
        if (!request.result.objectStoreNames.contains(musicStore)) {
          request.result.createObjectStore(musicStore);
        }
      });
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(request.error));
    });
  }

  async function save(blob, name) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(recordingStore, "readwrite");
      transaction.objectStore(recordingStore).put({ blob, name }, "pending");
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }

  async function get() {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = database.transaction(recordingStore, "readonly")
        .objectStore(recordingStore)
        .get("pending");
      request.addEventListener("success", () => resolve(request.result || null));
      request.addEventListener("error", () => reject(request.error));
    });
  }

  async function remove() {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(recordingStore, "readwrite");
      transaction.objectStore(recordingStore).delete("pending");
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }

  async function saveBackground(blob, name) {
    const database = await openDatabase();
    const key = `background-${Date.now()}`;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(backgroundStore, "readwrite");
      transaction.objectStore(backgroundStore).put(
        { blob, name, savedAt: Date.now() },
        key
      );
      transaction.addEventListener("complete", () => resolve(key));
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }

  async function listBackgrounds() {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const items = [];
      const request = database.transaction(backgroundStore, "readonly")
        .objectStore(backgroundStore)
        .openCursor();
      request.addEventListener("success", () => {
        const cursor = request.result;
        if (cursor) {
          items.push({ key: cursor.key, ...cursor.value });
          cursor.continue();
        } else {
          resolve(items);
        }
      });
      request.addEventListener("error", () => reject(request.error));
    });
  }

  async function getBackground(key) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = database.transaction(backgroundStore, "readonly")
        .objectStore(backgroundStore)
        .get(key);
      request.addEventListener("success", () => resolve(request.result || null));
      request.addEventListener("error", () => reject(request.error));
    });
  }

  async function removeBackground(key) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(backgroundStore, "readwrite");
      transaction.objectStore(backgroundStore).delete(key);
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }

  async function saveMusic(blob, name) {
    const database = await openDatabase();
    const key = `music-${Date.now()}`;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(musicStore, "readwrite");
      transaction.objectStore(musicStore).put(
        { blob, name, savedAt: Date.now() },
        key
      );
      transaction.addEventListener("complete", () => resolve(key));
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }

  async function listMusic() {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const items = [];
      const request = database.transaction(musicStore, "readonly")
        .objectStore(musicStore)
        .openCursor();
      request.addEventListener("success", () => {
        const cursor = request.result;
        if (cursor) {
          items.push({ key: cursor.key, ...cursor.value });
          cursor.continue();
        } else {
          resolve(items);
        }
      });
      request.addEventListener("error", () => reject(request.error));
    });
  }

  async function getMusic(key) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = database.transaction(musicStore, "readonly")
        .objectStore(musicStore)
        .get(key);
      request.addEventListener("success", () => resolve(request.result || null));
      request.addEventListener("error", () => reject(request.error));
    });
  }

  async function removeMusic(key) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(musicStore, "readwrite");
      transaction.objectStore(musicStore).delete(key);
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }

  window.MJRecordingStore = {
    save,
    get,
    remove,
    saveBackground,
    listBackgrounds,
    getBackground,
    removeBackground,
    saveMusic,
    listMusic,
    getMusic,
    removeMusic,
  };
})();
