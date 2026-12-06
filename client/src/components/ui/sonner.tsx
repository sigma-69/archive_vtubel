import { Toaster as SonnerToaster, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        style: {
          fontFamily: '"Plus Jakarta Sans Variable", ui-sans-serif, system-ui, sans-serif',
          borderRadius: "0.75rem",
          fontSize: "0.8125rem",
          boxShadow: "0 16px 38px -14px rgba(15, 28, 43, 0.24)",
        },
      }}
      {...props}
    />
  );
}
