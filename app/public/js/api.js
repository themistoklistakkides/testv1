const Api = (() => {
  async function post(path, body) {
    let response;
    try {
      response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new Error('Network error — check your connection.');
    }

    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      // no body
    }

    if (!response.ok) {
      throw new Error((data && data.error) || `Request failed (${response.status})`);
    }
    return data;
  }

  return { post };
})();
