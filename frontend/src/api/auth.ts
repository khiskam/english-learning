import { apiRequest } from "./client";

export type User = {
  id: string;
  displayName: string;
  email: string;
  createdAt?: string;
};
export const getCurrentUser = () => apiRequest<User>("/users/me");
export const getAuthSession = () => apiRequest<{ id: string }>("/auth/me");
export const login = (input: { email: string; password: string }) =>
  apiRequest<{ user: User }>("/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
export const register = (input: {
  displayName: string;
  email: string;
  password: string;
  passwordConfirmation: string;
}) =>
  apiRequest<User>("/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
export const logout = () =>
  apiRequest<void>("/auth/logout", { method: "POST" });
export const updateProfile = (input: { displayName: string }) =>
  apiRequest<User>("/users/me", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
