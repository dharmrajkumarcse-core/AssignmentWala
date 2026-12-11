import { createApp } from '../src/app.js';

let appPromise = null;

function getApp() {
  if (!appPromise) {
    appPromise = createApp();
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app.handleRequest(req, res);
}

