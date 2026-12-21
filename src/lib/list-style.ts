import {
  BookOpen,
  Briefcase,
  Code,
  Dumbbell,
  GraduationCap,
  Heart,
  Home,
  ListTodo,
  Music,
  PawPrint,
  Plane,
  ShoppingCart,
  Sparkles,
  Star,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export const LIST_COLORS = [
  "violet",
  "blue",
  "teal",
  "green",
  "amber",
  "orange",
  "red",
  "pink",
] as const;
export type ListColor = (typeof LIST_COLORS)[number];

export function colorClass(color: string): string {
  return (LIST_COLORS as readonly string[]).includes(color) ? `lc-${color}` : "lc-violet";
}

export const LIST_ICONS: Record<string, LucideIcon> = {
  list: ListTodo,
  home: Home,
  work: Briefcase,
  book: BookOpen,
  school: GraduationCap,
  shopping: ShoppingCart,
  heart: Heart,
  star: Star,
  sport: Dumbbell,
  travel: Plane,
  music: Music,
  code: Code,
  pet: PawPrint,
  food: Utensils,
  money: Wallet,
  sparkles: Sparkles,
};

export function iconFor(icon: string): LucideIcon {
  return LIST_ICONS[icon] ?? ListTodo;
}
