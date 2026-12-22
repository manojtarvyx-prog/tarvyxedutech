import { Link } from "react-router-dom";
import { EmptyState } from "../components/ui/index.jsx";

export default function NotFound() {
  return (
    <div className="page">
      <EmptyState title="Page not found" text="That page doesn't exist in the Teacher Portal." action={<Link to="/" className="btn btn-primary">Go to overview</Link>} />
    </div>
  );
}
