import { InterviewRoom } from "@/components/InterviewRoom";

export default async function InterviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ audio?: string; voice?: string }>;
}) {
  const { sessionId } = await params;
  const sp = await searchParams;
  const audioMode = sp.voice === "deepgram" || sp.audio === "1" || sp.audio === "true";
  return <InterviewRoom sessionId={sessionId} audioMode={audioMode} />;
}
