import { SignupScreen } from "@fp/product-shell";
import { BRAND } from "@/studio/brand.generated";

// Same-origin paths only: the login API sanitises the return path again and falls back to the surface root.
export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const params = await searchParams;
  const raw = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const returnTo = typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
  return <SignupScreen lang="en" brandName={BRAND.name} {...(returnTo === undefined ? {} : { returnTo })} />;
}
