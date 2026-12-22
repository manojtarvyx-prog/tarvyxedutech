import { Link } from "react-router-dom";
import { EmptyState } from "../components/ui/index";

export default function NotFound() {
  return (
    <div className="page">
      <EmptyState title="Page not found" text="That page doesn't exist in the Teacher Portal." action={<Link to="/teacher/studio" className="btn btn-primary">Go to overview</Link>} />
    </div>
  );
}
