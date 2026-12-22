import React from "react";

const COURSE_RULES: Array<[string, string, string]> = [
  ["quantum", "tarvyx-course-icons/quantum.png", "#A855F7"],
  ["nlp", "tarvyx-course-icons/nlp.png", "#3B82F6"],
  ["natural language", "tarvyx-course-icons/nlp.png", "#3B82F6"],
  ["llm", "tarvyx-course-icons/llm.png", "#F59E0B"],
  ["generative", "tarvyx-course-icons/llm.png", "#F59E0B"],
  ["deep learning", "tarvyx-course-icons/deep-learning.png", "#8B5CF6"],
  ["neural", "tarvyx-course-icons/deep-learning.png", "#8B5CF6"],
  ["machine learning", "tarvyx-course-icons/machine-learning.png", "#22C55E"],
  ["ml", "tarvyx-course-icons/machine-learning.png", "#22C55E"],
  ["eda", "tarvyx-course-icons/eda.png", "#F97316"],
  ["visuali", "tarvyx-course-icons/eda.png", "#F97316"],
  ["data science", "tarvyx-course-icons/data-science.png", "#F97316"],
  ["data", "tarvyx-course-icons/data-science.png", "#F97316"],
  ["python", "course-icons/python.svg", "#8B5CF6"],
];

export function matchCourse(course?: string | null): { img: string; color: string } {
  const c = (course || "").toLowerCase();
  const words = c.split(/\s+/);
  for (const [key, img, color] of COURSE_RULES) {
    if (words.includes(key) || (key.length > 3 && c.includes(key))) {
      return { img, color };
    }
  }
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
