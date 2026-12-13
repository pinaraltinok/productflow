import { PublicClientApplication } from "@azure/msal-browser";

export const msalInstance = new PublicClientApplication({
  auth: {
    clientId: "32c87646-4e27-4b21-9ff2-e9f1c88dd4c4",
    authority:
      "https://login.microsoftonline.com/652e4331-69ed-462d-b7ee-a2c935fc565b",
    redirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "sessionStorage",
  },
});

export const loginRequest = {
  scopes: [
    "api://b050dfac-fa62-43f9-ba7e-8276c78bb87f/access_as_user",
  ],
};