import DispatchResult from "@/components/emergency/DispatchResult";

export default function ResultPage({ params }: { params: { id: string } }) {
  return <DispatchResult id={params.id} />;
}
