import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  className?: string;
}

export function UserAvatar({ name, avatarUrl, className }: UserAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  const initial = (name.trim().slice(0, 1) || "?").toUpperCase();

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setFailed(true)}
        className={cn(
          "shrink-0 rounded-full border border-[var(--border)] bg-[var(--secondary)] object-cover",
          className
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-[var(--primary)] font-semibold uppercase text-[var(--primary-foreground)]",
        className
      )}
    >
      {initial}
    </span>
  );
}
