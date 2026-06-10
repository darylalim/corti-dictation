import DictationApp from "@/components/dictation-app";

export default function Home() {
  return <DictationApp region={process.env.CORTI_ENVIRONMENT ?? "us"} />;
}
