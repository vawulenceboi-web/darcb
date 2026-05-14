export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-secondary px-4 py-6">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <img
            src="/apple-icon.png"
            alt="Darcbugs"
            className="h-16 w-auto object-contain"
          />
        </div>
        {children}
      </div>
    </div>
  );
}
