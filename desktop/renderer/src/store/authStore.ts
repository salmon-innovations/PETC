/**
 * Local auth store — authenticates against the sidecar's /auth/login endpoint.
 * Credentials are verified against the local SQLite users table (no cloud needed).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import axios from "axios";
import type { User } from "../types";

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  updateProfile: (profile: Partial<User>) => Promise<User>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateAvatar: (avatarData: { avatarColor?: string; avatarUrl?: string | null }) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      async login(email, password) {
        const base = await window.petcBridge.getSidecarUrl();
        const { data } = await axios.post(`${base}/auth/login`, { email, password });
        const prevUser = get().user;
        const newUser: User = {
          ...data.user,
          avatarColor: prevUser?.id === data.user.id ? prevUser?.avatarColor : undefined,
          avatarUrl: prevUser?.id === data.user.id ? prevUser?.avatarUrl : undefined,
        };
        set({ user: newUser, token: data.token, isAuthenticated: true });
      },

      logout() {
        set({ user: null, token: null, isAuthenticated: false });
      },

      async updateProfile(profileUpdates) {
        const currentUser = get().user;
        const token = get().token;
        if (!currentUser || !token) throw new Error("Sign in again to update your profile");
        const base = await window.petcBridge.getSidecarUrl();
        const { data } = await axios.put(`${base}/auth/profile`, {
          email: profileUpdates.email ?? currentUser.email,
          full_name: profileUpdates.fullName ?? currentUser.fullName,
          tesda_cert_no: profileUpdates.tesdaCertNo ?? currentUser.tesdaCertNo,
          certification_no: profileUpdates.certificationNo ?? currentUser.certificationNo,
        }, { headers: { Authorization: `Bearer ${token}` } });
        const updatedUser: User = {
          ...currentUser,
          ...data,
          avatarColor: currentUser.avatarColor,
          avatarUrl: currentUser.avatarUrl,
        };

        set({ user: updatedUser });
        return updatedUser;
      },

      async changePassword(currentPassword, newPassword) {
        const token = get().token;
        if (!token) throw new Error("Sign in again to change your password");
        const base = await window.petcBridge.getSidecarUrl();
        try {
          await axios.post(`${base}/auth/change-password`, {
            current_password: currentPassword,
            new_password: newPassword,
          }, { headers: { Authorization: `Bearer ${token}` } });
        } catch (err: unknown) {
          const errorObj = err as { response?: { data?: { detail?: string } }; message?: string };
          const detail = errorObj.response?.data?.detail || errorObj.message || "Failed to update password";
          throw new Error(detail);
        }
      },

      updateAvatar({ avatarColor, avatarUrl }) {
        const currentUser = get().user;
        if (!currentUser) return;
        const updatedUser: User = {
          ...currentUser,
          ...(avatarColor !== undefined ? { avatarColor } : {}),
          ...(avatarUrl !== undefined ? { avatarUrl } : {}),
        };
        set({ user: updatedUser });
      },
    }),
    { name: "petc-auth", partialize: (s) => ({ user: s.user, token: s.token, isAuthenticated: s.isAuthenticated }) }
  )
);
