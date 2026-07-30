import { MessageCircle } from "lucide-react";

const WHATSAPP_NUMBER = "5554997151831";
const WHATSAPP_MSG = encodeURIComponent("Olá! Preciso de suporte com o Lente.Galeria.");

export function SupportButton() {
  return (
    <a
      href={`https://wa.me/${WHATSAPP_NUMBER}?text=${WHATSAPP_MSG}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Suporte via WhatsApp"
      className="fixed bottom-5 right-5 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-110"
    >
      <MessageCircle className="h-6 w-6" />
    </a>
  );
}
