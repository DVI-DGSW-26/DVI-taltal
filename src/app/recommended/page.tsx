import type { Metadata } from "next";
import { RecommendedList } from "@/components/RecommendedList";

export const metadata: Metadata = { title: "추천" };

export default function RecommendedPage() {
  return (
    <section className="@container mx-auto max-w-6xl">
      <RecommendedList />
    </section>
  );
}
