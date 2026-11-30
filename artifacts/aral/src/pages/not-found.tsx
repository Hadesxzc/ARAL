import { Page, ButtonLink } from "@/components/site";

export default function NotFound() {
  return (
    <Page>
      <div className="max-w-[36rem] py-24">
        <h1 className="text-[24px] font-medium">Page not found</h1>
        <p className="mt-3 text-ink-2">This address does not match any page in ARAL.</p>
        <ButtonLink href="/" className="mt-6" variant="secondary">Back to the start</ButtonLink>
      </div>
    </Page>
  );
}
