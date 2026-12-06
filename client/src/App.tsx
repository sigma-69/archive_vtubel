import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/auth/AuthContext";
import { RequireAuth, RequireStaff } from "@/auth/guards";
import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/i18n/I18nContext";
import { AccountPage } from "@/pages/AccountPage";
import { AdminPage } from "@/pages/AdminPage";
import { ArtistProfilePage } from "@/pages/ArtistProfilePage";
import { ArtistsDirectoryPage } from "@/pages/ArtistsDirectoryPage";
import { ArtworkDetailPage } from "@/pages/ArtworkDetailPage";
import { CommunityPage } from "@/pages/CommunityPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { GalleryPage } from "@/pages/GalleryPage";
import { LoginPage } from "@/pages/LoginPage";
import { MyArtworksPage } from "@/pages/MyArtworksPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { UploadPage } from "@/pages/UploadPage";
import { WelcomePage } from "@/pages/WelcomePage";

export default function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<WelcomePage />} />
            <Route path="/gallery" element={<GalleryPage />} />
            <Route path="/community" element={<CommunityPage />} />
            <Route path="/artists" element={<ArtistsDirectoryPage />} />
            <Route path="/art/:id" element={<ArtworkDetailPage />} />
            <Route path="/artist/:username" element={<ArtistProfilePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route
              path="/upload"
              element={
                <RequireAuth>
                  <UploadPage />
                </RequireAuth>
              }
            />
            <Route
              path="/me"
              element={
                <RequireAuth>
                  <MyArtworksPage />
                </RequireAuth>
              }
            />
            <Route
              path="/account"
              element={
                <RequireAuth>
                  <AccountPage />
                </RequireAuth>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireStaff>
                  <AdminPage />
                </RequireStaff>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </I18nProvider>
  );
}
