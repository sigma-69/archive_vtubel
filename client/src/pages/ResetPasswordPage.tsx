import { Navigate } from "react-router-dom";

/**
 * Legacy route: password reset now uses a 6-digit email OTP entered on /forgot-password.
 * Old reset links (if any are still in inboxes) land here and are redirected to the OTP flow.
 */
export function ResetPasswordPage() {
  return <Navigate to="/forgot-password" replace />;
}
