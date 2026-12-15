import { UserArea } from "@/components/user-area";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <UserArea>{children}</UserArea>;
}
