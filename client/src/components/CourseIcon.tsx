import React from "react";

const COURSE_RULES: Array<{ keys: string[]; img: string; color: string }> = [
  { keys: ["python", "python programming"], img: "tarvyx-course-icons/python.png", color: "#3B82F6" },
  { keys: ["quantum", "quantum computing"], img: "tarvyx-course-icons/quantum.png", color: "#A855F7" },
  { keys: ["nlp", "natural language processing", "natural language"], img: "tarvyx-course-icons/nlp.png", color: "#3B82F6" },
  { keys: ["llm", "llms", "generative ai", "genai", "generative"], img: "tarvyx-course-icons/llm.png", color: "#F59E0B" },
  { keys: ["eda", "exploratory data analysis", "data visualization", "visuali"], img: "tarvyx-course-icons/eda.png", color: "#F97316" },
  { keys: ["machine learning", "ml"], img: "tarvyx-course-icons/machine-learning.png", color: "#22C55E" },
  { keys: ["deep learning", "neural network", "neural networks", "neural"], img: "tarvyx-course-icons/deep-learning.png", color: "#8B5CF6" },
  { keys: ["data science", "data"], img: "tarvyx-course-icons/data-science.png", color: "#F97316" },
];

export function matchCourse(course?: string | null): { img: string; color: string } {
  const c = (course || "").trim().toLowerCase();
  if (!c) return { img: "course-icons/general.svg", color: "#8B5CF6" };

  // 1. Exact course/subject match first so "Python" never falls into another course.
  for (const rule of COURSE_RULES) {
    if (rule.keys.includes(c)) {
      return { img: rule.img, color: rule.color };
    }
  }

  // 2. Word-boundary / phrase match, prioritizing the earliest match in the title.
  const words = c.split(/[^a-z0-9]+/).filter(Boolean);
  let best: { pos: number; len: number; img: string; color: string } | null = null;
  for (const rule of COURSE_RULES) {
    for (const key of rule.keys) {
      let pos = -1;
      if (key.length <= 3) {
        if (words.includes(key)) {
          pos = c.indexOf(key);
        }
      } else {
        pos = c.indexOf(key);
      }
      if (pos !== -1) {
        if (!best || pos < best.pos || (pos === best.pos && key.length > best.len)) {
          best = { pos, len: key.length, img: rule.img, color: rule.color };
        }
      }
    }
  }
  if (best) return { img: best.img, color: best.color };
  return { img: "course-icons/general.svg", color: "#8B5CF6" };
}

export function CourseIcon({ course, size = 20 }: { course?: string | null; size?: number }) {
  const { img } = matchCourse(course);
  return (
    <img
      className="course-ic"
      src={`/static/img/${img}`}
      alt=""
      title={course || ""}
      width={size + 6}
      height={size + 6}
      loading="lazy"
      decoding="async"
      style={{
        width: `${size + 6}px`,
        height: `${size + 6}px`,
        objectFit: "contain",
        verticalAlign: "middle",
        flexShrink: 0,
      }}
    />
  );
}
