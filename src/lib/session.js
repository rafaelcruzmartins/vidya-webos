import { load, save } from "./storage.js";

const K_SERVER = "vidya.server";
const K_TOKEN = "vidya.token";
const K_USER = "vidya.user";

function parseUser(raw) {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export const session = {
  server: load(K_SERVER),
  token: load(K_TOKEN),
  user: parseUser(load(K_USER)),

  setServer(url) {
    this.server = url;
    save(K_SERVER, url);
  },
  setLogin(token, user) {
    this.token = token;
    this.user = user || null;
    save(K_TOKEN, token);
    save(K_USER, user ? JSON.stringify(user) : null);
  },
  clearLogin() {
    this.token = null;
    this.user = null;
    save(K_TOKEN, null);
    save(K_USER, null);
  },
};
