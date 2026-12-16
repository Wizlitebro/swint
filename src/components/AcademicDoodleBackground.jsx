import { useState } from 'react';
import {
  Atom, Award, Book, BookMarked, BookOpen, Brain, Calculator, ClipboardList,
  Compass, FlaskConical, Globe, GraduationCap, Languages, Lightbulb, Microscope,
  NotebookPen, Pencil, Ruler, School, Sigma, Telescope,
} from 'lucide-react';

const ACADEMIC_ICONS = [
  Atom, Award, Book, BookMarked, BookOpen, Brain, Calculator, ClipboardList,
  Compass, FlaskConical, Globe, GraduationCap, Languages, Lightbulb, Microscope,
  NotebookPen, Pencil, Ruler, School, Sigma, Telescope,
];

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function createDoodles() {
  const positions = shuffle(Array.from({ length: 20 }, (_, index) => ({
    column: (index % 4) + 1,
    row: Math.floor(index / 4) + 1,
  })));

  return shuffle(ACADEMIC_ICONS).slice(0, positions.length).map((Icon, index) => ({
    Icon,
    ...positions[index],
    rotation: Math.round(Math.random() * 36 - 18),
  }));
}

export default function AcademicDoodleBackground() {
  const [doodles] = useState(createDoodles);

  return (
    <div className="academic-doodle-background" aria-hidden="true">
      {doodles.map(({ Icon, column, row, rotation }, index) => (
        <span
          className="academic-doodle-mark"
          key={index}
          style={{ gridColumn: column, gridRow: row, transform: `rotate(${rotation}deg)` }}
        >
          <Icon />
        </span>
      ))}
    </div>
  );
}
