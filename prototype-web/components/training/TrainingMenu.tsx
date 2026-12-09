import {
  ArrowRight,
  BookOpen,
  Bot,
  Crown,
  Gauge,
  GraduationCap,
  Hash,
  ShieldAlert,
  Swords,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { PageHeader, Tag } from "../ui";

export type TrainingExerciseId =
  | "elo"
  | "tactics"
  | "endgames"
  | "openings"
  | "my-errors"
  | "mate-n"
  | "free-play"
  | "error-bands"
  | "coach";

interface ExerciseCard {
  id: TrainingExerciseId;
  name: string;
  description: string;
  icon: LucideIcon;
}

/** The nine training exercises, all live and actionable. */
const EXERCISES: ExerciseCard[] = [
  {
    id: "elo",
    name: "Entraînement Elo",
    description: "Jouez un coup, Stockfish le classe et montre le meilleur.",
    icon: Gauge,
  },
  {
    id: "tactics",
    name: "Tactiques",
    description: "Mats rapides classiques, du plus facile au plus difficile.",
    icon: Swords,
  },
  {
    id: "endgames",
    name: "Finales",
    description: "Une finale tirée au hasard à convertir jusqu'au mat contre le moteur.",
    icon: Crown,
  },
  {
    id: "openings",
    name: "Ouvertures",
    description: "Mémorisez les premières lignes qui vous correspondent.",
    icon: BookOpen,
  },
  {
    id: "my-errors",
    name: "Erreurs de mes parties",
    description: "Rejouez les erreurs repérées dans vos parties Chess.com.",
    icon: TriangleAlert,
  },
  {
    id: "mate-n",
    name: "Mat en N coups",
    description: "Une position tirée au hasard à mater en 1 à 4 coups contre la meilleure défense.",
    icon: Hash,
  },
  {
    id: "free-play",
    name: "Jouer librement",
    description: "Affrontez un bot calibré sur votre Elo, avec pendule, indices et annulation.",
    icon: Bot,
  },
  {
    id: "error-bands",
    name: "Erreurs courantes de mon Elo",
    description: "Travaillez les erreurs typiques de votre tranche, avec un bilan et des drills.",
    icon: ShieldAlert,
  },
  {
    id: "coach",
    name: "Jouer avec l'entraîneur",
    description: "Jouez une partie contre Marcel : il commente, fait chercher et vous fait rejouer vos erreurs.",
    icon: GraduationCap,
  },
];

export default function TrainingMenu({
  onOpen,
}: {
  onOpen: (id: TrainingExerciseId) => void;
}) {
  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Menu des exercices"
        title="Entraînement"
        subtitle="Neuf exercices disponibles, chacun avec ses propres positions et sa validation."
        icon={Gauge}
        actions={
          <Tag tone="green" dot>
            {EXERCISES.length} exercices disponibles
          </Tag>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {EXERCISES.map((exercise) => {
          const Icon = exercise.icon;
          return (
            <button
              key={exercise.id}
              type="button"
              onClick={() => onOpen(exercise.id)}
              className="panel focus-ring group relative flex min-h-[148px] min-w-0 flex-col rounded-xl p-4 text-left transition-colors hover:border-[#3d6a52]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3a6b53] bg-[#13241c] text-[#7fe0aa]">
                  <Icon size={16} aria-hidden="true" />
                </span>
              </div>
              <h2 className="mt-3 text-[12.5px] font-bold tracking-[-0.01em] text-[#e6f1ea]">
                {exercise.name}
              </h2>
              <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-[#8a9c92]">
                {exercise.description}
              </p>
              <span className="mt-auto flex items-center gap-1 pt-3 text-[9px] font-bold text-[#84cfa8]">
                Ouvrir l'exercice
                <ArrowRight
                  size={11}
                  aria-hidden="true"
                  className="transition group-hover:translate-x-0.5"
                />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
