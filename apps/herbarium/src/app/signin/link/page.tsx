"use client";
import { DEFAULT_AUTH_LINKS, LinkLandingHost } from "@fp/ui/login/host";

export default function SigninLinkPage(): React.JSX.Element {
  return <LinkLandingHost lang="en" base="/v1/login" links={DEFAULT_AUTH_LINKS} returnTo="/dashboard" />;
}
