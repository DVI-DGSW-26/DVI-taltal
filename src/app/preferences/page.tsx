import type { Metadata } from "next";
import { PreferencesForm } from "@/components/PreferencesForm";

export const metadata: Metadata = { title: "관심 설정" };

export default function PreferencesPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PreferencesForm />
    </div>
  );
}
