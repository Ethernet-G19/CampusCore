import AcademicDashboard from "@/components/academic/AcademicDashboard";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Academic Dashboard | CampusCore",
  description: "University academic hierarchy management: Faculties, Degrees, and Batches.",
};

export default function AdminAcademicPage() {
  return <AcademicDashboard />;
}
