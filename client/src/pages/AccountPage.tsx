import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, setCsrfToken } from "@/lib/api";
import { formatDate } from "@/lib/artwork";

export function AccountPage() {
  const { user, isAdmin, updateProfile } = useAuth();
  const { locale, t } = useI18n();

  const [bio, setBio] = useState(user?.bio ?? "");
  const [socialUrl, setSocialUrl] = useState(user?.socialUrl ?? "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFields, setProfileFields] = useState<Record<string, string>>({});
  const [profileSaved, setProfileSaved] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (user) {
      setBio(user.bio ?? "");
      setSocialUrl(user.socialUrl ?? "");
    }
  }, [user]);

  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (profileBusy) return;
    setProfileBusy(true);
    setProfileError(null);
    setProfileFields({});
    setProfileSaved(false);
    try {
      await updateProfile(bio.trim(), socialUrl.trim());
      setProfileSaved(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setProfileFields(err.fields);
        setProfileError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setProfileError(t.account.profileError);
      }
    } finally {
      setProfileBusy(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFields({});
    setDone(false);

    if (newPassword !== confirm) {
      setFields({ confirm: t.account.passwordMismatch });
      return;
    }

    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; csrfToken?: string }>("/api/auth/change-password", {
        currentPassword,
        newPassword,
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      setDone(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setError(t.account.passwordError);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-3xl px-6 py-10 sm:px-10 sm:py-14 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-6">
          <div>
            <GooeyBlurText
              as="div"
              text={t.account.eyebrow}
              variant="ui"
              animateOnMount
              className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
            />
            <GooeyBlurText
              as="h1"
              text={t.account.title}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="font-serif-editorial text-4xl font-semibold tracking-tight"
            />
          </div>
          {user && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/artist/${encodeURIComponent(user.username)}`}>
                {t.account.viewPublicProfile}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>

        {user && (
          <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="grid h-12 w-12 place-items-center rounded-full bg-[var(--primary)] text-base font-semibold uppercase text-[var(--primary-foreground)]">
                  {user.username.slice(0, 1)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold">{user.username}</span>
                    {isAdmin && (
                      <Badge variant="gold">
                        <ShieldCheck className="h-3 w-3" />
                        {t.authMenu.superAdmin}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)]">{user.email}</div>
                </div>
              </div>
              <div className="font-mono-code text-xs text-[var(--muted-foreground)]">
                {t.account.joined} {formatDate(user.createdAt, locale)}
              </div>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
          <h2 className="text-sm font-semibold">{t.account.profileTitle}</h2>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t.account.profileSubtitle}</p>

          <form onSubmit={onSaveProfile} className="mt-5 max-w-lg space-y-4" noValidate>
            {profileSaved && <Alert tone="success">{t.account.profileSaved}</Alert>}
            {profileError && <Alert>{profileError}</Alert>}

            <div className="space-y-1.5">
              <Label htmlFor="prof-bio">{t.account.bioLabel}</Label>
              <Textarea
                id="prof-bio"
                maxLength={240}
                placeholder={t.account.bioPlaceholder}
                aria-invalid={!!profileFields.bio}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
              <FieldError message={profileFields.bio} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-social">{t.account.socialLabel}</Label>
              <Input
                id="prof-social"
                type="url"
                maxLength={200}
                placeholder={t.account.socialPlaceholder}
                aria-invalid={!!profileFields.socialUrl}
                value={socialUrl}
                onChange={(e) => setSocialUrl(e.target.value)}
              />
              <FieldError message={profileFields.socialUrl} />
            </div>

            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? t.account.savingProfile : t.account.saveProfile}
            </Button>
          </form>
        </section>

        <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
          <h2 className="text-sm font-semibold">{t.account.passwordTitle}</h2>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            {t.account.passwordSubtitle}
          </p>

          <form onSubmit={onSubmit} className="mt-5 max-w-md space-y-4" noValidate>
            {done && <Alert tone="success">{t.account.passwordDone}</Alert>}
            {error && <Alert>{error}</Alert>}

            <div className="space-y-1.5">
              <Label htmlFor="cur-pw">{t.account.currentPw}</Label>
              <Input
                id="cur-pw"
                type="password"
                autoComplete="current-password"
                required
                aria-invalid={!!fields.currentPassword}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <FieldError message={fields.currentPassword} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-pw">{t.account.newPw}</Label>
              <Input
                id="new-pw"
                type="password"
                autoComplete="new-password"
                required
                maxLength={128}
                aria-invalid={!!fields.newPassword}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p className="text-[11px] text-[var(--muted-foreground)]">{t.auth.passwordRule}</p>
              <FieldError message={fields.newPassword} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cf-pw">{t.account.confirmPw}</Label>
              <Input
                id="cf-pw"
                type="password"
                autoComplete="new-password"
                required
                aria-invalid={!!fields.confirm}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
              <FieldError message={fields.confirm} />
            </div>

            <Button
              type="submit"
              disabled={busy || !currentPassword || !newPassword || !confirm}
            >
              {busy ? t.account.updatingPw : t.account.updatePw}
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}
