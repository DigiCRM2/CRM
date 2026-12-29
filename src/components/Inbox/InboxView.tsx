import React, { useEffect, useState, useRef, useMemo } from "react";
import { apiFetch } from "@/lib/apiClient";
import {
  Conversation,
  Message,
  SocialChannel,
  LeadSentiment,
  PipelineStage,
  QuickReply,
} from "../../types";
import {
  MessageSquare,
  Send,
  Sparkles,
  Phone,
  Mail,
  Tag,
  Coins,
  TrendingUp,
  CheckCircle,
  Clock,
  CheckCheck,
  Image as ImageIcon,
  Paperclip,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  FileText,
  RefreshCw,
  Zap,
  Chrome,
  Calendar,
  Mic,
  Star,
  ExternalLink,
  SlidersHorizontal,
  Edit3,
  FolderOpen,
  Plus,
  Smile,
  MessageCircle,
  X,
  Instagram,
  Twitter,
  Flame,
  AlertTriangle,
  Globe,
  Building2,
  Target,
  ArrowRight,
  Lightbulb,
  Headset,
  Rocket,
  Briefcase,
  Trash2,
  Maximize2,
} from "lucide-react";
import { FacebookIcon } from "../icons/FacebookIcon";
import { QuickRepliesModal } from "./QuickRepliesModal";
import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ReadonlyURLSearchParams } from "next/navigation";
import { AI_MODEL_NAME } from "@/lib/constants";

interface InboxViewProps {
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  messagesMap: Record<string, Message[]>;
  onSendMessage: (
    conversationId: string,
    text: string,
    aiGenerated?: boolean,
    mediaUrl?: string,
  ) => Promise<void> | void;
  onUpdateContactStage: (contactId: string, newStage: PipelineStage) => void;
  onUpdateContactTags: (contactId: string, newTags: string[]) => void;
  onUpdateContactNotes: (contactId: string, newNotes: string) => void;
  searchQuery: string;
  quickReplies?: QuickReply[];
  onUpdateQuickReplies?: (updated: QuickReply[]) => void;
  pathname: string;
  searchParams: ReadonlyURLSearchParams;
  router: AppRouterInstance;
  onDeleteMessage?: (conversationId: string, messageId: string) => void;

  onUpdateContactDetails?: (
    contactId: string,
    details: { phone: string | null; email: string | null },
  ) => void;
  onUpdateContactDealValue?: (contactId: string, newDealValue: number) => void;
}

interface CollapsibleSectionProps {
  sectionKey: string;
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  headerExtra?: React.ReactNode;
  bgClassName?: string;
}

const getReferencedChannels = (text: string): SocialChannel[] => {
  if (!text) return [];
  const match = text.match(/\[Ref:\s*([A-Za-z])/i);
  if (!match) return [];

  const prefix = match[1].toUpperCase();
  const channels: SocialChannel[] = [];

  if (prefix === "F") {
    channels.push("messenger");
  } else if (prefix === "I") {
    channels.push("instagram");
  }

  return channels;
};

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  sectionKey,
  title,
  icon,
  isOpen,
  onToggle,
  children,
  headerExtra,
  bgClassName = "",
}) => {
  const panelId = `contact-panel-section-${sectionKey}`;
  return (
    <div className={`border-b border-slate-200 ${bgClassName}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={panelId}
        className="w-full flex items-center justify-between p-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:ring-inset"
        style={isOpen ? { paddingBottom: "0.5rem" } : undefined}
      >
        <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
          {icon}
          <span>{title}</span>
        </span>
        <div className="flex items-center gap-2">
          {headerExtra}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </div>
      </button>
      {isOpen && (
        <div id={panelId} role="region" className="px-4 pb-4 space-y-2.5">
          {children}
        </div>
      )}
    </div>
  );
};

function useRetryCountdown(): [number, (seconds: number) => void] {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const intervalId = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(intervalId);
  }, [secondsLeft]);

  const start = (seconds: number) => {
    setSecondsLeft(
      Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
    );
  };

  return [secondsLeft, start];
}

// Límites de peso configurables (en MB)
const MAX_IMAGE_SIZE_MB =
  Number(process.env.NEXT_PUBLIC_MAX_IMAGE_SIZE_MB) || 16;
const MAX_VIDEO_SIZE_MB =
  Number(process.env.NEXT_PUBLIC_MAX_VIDEO_SIZE_MB) || 16;

const MAIN_QUICK_REPLY_CATEGORIES = [
  "BRANDING Y DISEÑO",
  "DISEÑO Y DESARROLLO WEB",
  "GESTIÓN DE REDES SOCIALES",
  "MARKETING Y GESTIÓN DIGITAL",
] as const;

const normalizeCategory = (value?: string | null) =>
  (value || "").trim().toUpperCase();

interface QuickRepliesBarProps {
  quickReplies: QuickReply[];
  onExecute: (qr: QuickReply) => void;
  onOpenModal: () => void;
}

const QuickRepliesBar = React.memo<QuickRepliesBarProps>(
  ({ quickReplies, onExecute, onOpenModal }) => {
    // null = cerrado | "ALL" = todas | string = categoría específica
    const [activeCategory, setActiveCategory] = useState<string | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    // Pre-agrupa las plantillas una sola vez cuando cambia quickReplies
    const groupedReplies = useMemo(() => {
      const map: Record<string, QuickReply[]> = {};
      for (const cat of MAIN_QUICK_REPLY_CATEGORIES) {
        map[normalizeCategory(cat)] = [];
      }
      for (const qr of quickReplies) {
        const key = normalizeCategory(qr.category);
        if (!map[key]) map[key] = [];
        map[key].push(qr);
      }
      return map;
    }, [quickReplies]);

    const visibleReplies = useMemo(() => {
      if (activeCategory === null) return [];
      if (activeCategory === "ALL") return quickReplies;
      return groupedReplies[normalizeCategory(activeCategory)] || [];
    }, [activeCategory, quickReplies, groupedReplies]);

    // Cierra al hacer clic fuera o presionar Escape
    useEffect(() => {
      if (activeCategory === null) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") setActiveCategory(null);
      };
      const handleClickOutside = (e: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(e.target as Node)
        ) {
          setActiveCategory(null);
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }, [activeCategory]);

    const toggleCategory = (category: string) => {
      setActiveCategory((prev) => (prev === category ? null : category));
    };

    return (
      <div ref={containerRef} className="relative">
        {/* Panel Flotante de Plantillas (No empuja el historial del chat) */}
        {activeCategory !== null && (
          <div className="absolute bottom-full left-0 right-0 mb-2 z-30 bg-white border border-purple-200 rounded-2xl shadow-lg shadow-purple-950/10 overflow-hidden transition-all duration-150 ease-out">
            {/* Cabecera del panel en tono lavanda claro */}
            <div className="px-3 py-1.5 bg-purple-50/90 border-b border-purple-100 flex items-center justify-between">
              <span className="text-[10px] font-extrabold text-purple-900 uppercase tracking-wide flex items-center gap-1.5">
                <Zap className="w-3 h-3 text-purple-600" />
                {activeCategory === "ALL"
                  ? `Todas las plantillas (${visibleReplies.length})`
                  : `${activeCategory} (${visibleReplies.length})`}
              </span>
              <button
                type="button"
                onClick={() => setActiveCategory(null)}
                title="Cerrar (Esc)"
                className="p-0.5 text-purple-400 hover:text-purple-900 hover:bg-purple-100 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Lista de píldoras */}
            <div className="p-2.5">
              {visibleReplies.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory(null);
                    onOpenModal();
                  }}
                  className="text-[11px] text-purple-800 hover:text-purple-900 italic py-1 cursor-pointer block"
                >
                  No hay plantillas en esta categoría. Haz clic aquí para crear
                  una...
                </button>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1 scrollbar-thin">
                  {visibleReplies.map((qr) => (
                    <button
                      key={qr.id}
                      type="button"
                      onClick={() => {
                        onExecute(qr);
                        setActiveCategory(null);
                      }}
                      title={
                        qr.imageUrl
                          ? `Enviar: "${qr.text}" + Imagen adjunta`
                          : `Insertar: "${qr.text}"`
                      }
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 inline-flex items-center gap-1.5 transition-colors duration-100 cursor-pointer active:scale-95 border ${
                        qr.imageUrl
                          ? "bg-fuchsia-50 hover:bg-fuchsia-100 text-purple-950 border-fuchsia-200 font-bold"
                          : "bg-purple-50/40 hover:bg-purple-100/80 text-slate-800 hover:text-purple-950 border-purple-200/70 hover:border-purple-300"
                      }`}
                    >
                      <span>{qr.emoji || "⚡"}</span>
                      <span className="max-w-[170px] truncate">{qr.title}</span>
                      {qr.subcategory && (
                        <span className="text-[9px] text-purple-600/80 font-medium">
                          • {qr.subcategory}
                        </span>
                      )}
                      {qr.imageUrl && (
                        <ImageIcon className="w-3 h-3 text-fuchsia-600 shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Barra Compacta de Categorías */}
        <div className="flex items-center gap-1.5">
          {/* 1. Botón Principal: Morado oscuro institucional de Digimedia */}
          <button
            type="button"
            onClick={onOpenModal}
            title="Gestionar y crear plantillas rápidas"
            className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#2B1055] hover:bg-[#3F197A] text-white rounded-xl text-[11px] font-extrabold transition-colors duration-100 cursor-pointer shadow-xs"
          >
            <Zap className="w-3 h-3 text-fuchsia-300 shrink-0" />
            <span>Plantillas</span>
            <span className="px-1.5 py-0.2 bg-white/15 text-purple-100 rounded-full text-[9px] font-mono">
              {quickReplies.length}
            </span>
            <Plus className="w-3 h-3 text-purple-200 shrink-0" />
          </button>

          {/* 2. Las 4 Categorías Principales (Lavanda suave -> Morado activo) */}
          <div
            ref={scrollRef}
            onWheel={(e) => {
              if (e.deltaY !== 0) {
                e.preventDefault();
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap"
          >
            {MAIN_QUICK_REPLY_CATEGORIES.map((category) => {
              const isActive = activeCategory === category;
              const count =
                groupedReplies[normalizeCategory(category)]?.length ?? 0;

              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => toggleCategory(category)}
                  title={`Ver plantillas de ${category}`}
                  className={`px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold shrink-0 inline-flex items-center gap-1.5 transition-colors duration-100 cursor-pointer border ${
                    isActive
                      ? "bg-purple-700 text-white border-purple-700 shadow-xs shadow-purple-700/20"
                      : "bg-purple-50/75 hover:bg-purple-100 text-purple-950 border-purple-200/80"
                  }`}
                >
                  <span>{category}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-white text-purple-700 border border-purple-200/70"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 3. Botón "Todas" */}
          <button
            type="button"
            onClick={() => toggleCategory("ALL")}
            title={
              activeCategory === "ALL"
                ? "Cerrar lista de plantillas"
                : "Ver todas las plantillas"
            }
            className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors duration-100 ${
              activeCategory === "ALL"
                ? "bg-purple-700 border-purple-700 text-white shadow-xs"
                : "bg-white hover:bg-purple-50 border-purple-200 text-purple-900"
            }`}
          >
            <span>{activeCategory === "ALL" ? "Menos" : "Todas"}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                activeCategory === "ALL" ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>
    );
  },
);
QuickRepliesBar.displayName = "QuickRepliesBar";

export const InboxView: React.FC<InboxViewProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  messagesMap,
  onSendMessage,
  onDeleteMessage,
  onUpdateContactStage,
  onUpdateContactTags,
  onUpdateContactNotes,
  onUpdateContactDetails,
  onUpdateContactDealValue,
  searchQuery,
  quickReplies = [],
  onUpdateQuickReplies,
  searchParams,
  pathname,
  router,
}) => {
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [loadingConvId, setLoadingConvId] = useState<string | null>(null);
  const [mobileStage, setMobileStage] = useState<"list" | "chat" | "info">(
    "list",
  );
  const [inputText, setInputText] = useState<string>("");
  const [tagInput, setTagInput] = useState<string>("");
  const [isQuickRepliesModalOpen, setIsQuickRepliesModalOpen] =
    useState<boolean>(false);
  const [mediaPreview, setMediaPreview] = useState<{
    src: string;
    alt: string;
    type: "image" | "video";
  } | null>(null);

  // null = cerrado | "ALL" = todas las plantillas | string = categoría específica
  const [activeQuickReplyCategory, setActiveQuickReplyCategory] = useState<
    string | null
  >(null);

  const toggleQuickReplyCategory = (category: string) => {
    setActiveQuickReplyCategory((prev) =>
      prev === category ? null : category,
    );
  };

  const filteredQuickReplies =
    activeQuickReplyCategory === null
      ? []
      : activeQuickReplyCategory === "ALL"
        ? quickReplies
        : quickReplies.filter(
            (qr) =>
              normalizeCategory(qr.category) ===
              normalizeCategory(activeQuickReplyCategory),
          );

  // Estados para adjuntar Foto o Video con vista previa estilo WhatsApp Web
  const [attachedMedia, setAttachedMedia] = useState<{
    dataUrl: string;
    type: "image" | "video";
    name: string;
    sizeMB: string;
  } | null>(null);

  const [showAttachMenu, setShowAttachMenu] = useState<boolean>(false);

  const [isReadingFile, setIsReadingFile] = useState<boolean>(false);
  const [isSendingMedia, setIsSendingMedia] = useState<boolean>(false);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [attachedImageUrl, setAttachedImageUrl] = useState<string>("");
  const [showAttachInput, setShowAttachInput] = useState<boolean>(false);

  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Auto-ocultar errores de peso/formato después de 5 segundos
  useEffect(() => {
    if (!mediaUploadError) return;
    const timer = setTimeout(() => setMediaUploadError(null), 5000);
    return () => clearTimeout(timer);
  }, [mediaUploadError]);

  // Limpiar vista previa si cambia de conversación
  useEffect(() => {
    setAttachedMedia(null);
    setShowAttachMenu(false);
    setMediaUploadError(null);
  }, [activeConversationId]);

  const attachMediaFile = (file: File) => {
    setMediaUploadError(null);
    setShowAttachMenu(false);

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");

    if (!isImage && !isVideo) {
      setMediaUploadError(
        "Formato no permitido. Solo puedes subir imágenes o videos.",
      );
      return;
    }

    const maxMB = isVideo ? MAX_VIDEO_SIZE_MB : MAX_IMAGE_SIZE_MB;
    const fileSizeMB = file.size / (1024 * 1024);

    if (fileSizeMB > maxMB) {
      setMediaUploadError(
        `El ${isVideo ? "video" : "archivo de imagen"} (${fileSizeMB.toFixed(1)} MB) supera el límite máximo permitido de ${maxMB} MB.`,
      );
      return;
    }

    setIsReadingFile(true);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setIsReadingFile(false);
      if (ev.target?.result) {
        setAttachedMedia({
          dataUrl: ev.target.result as string,
          type: isVideo ? "video" : "image",
          name: file.name,
          sizeMB: `${fileSizeMB.toFixed(2)} MB`,
        });
      }
    };
    reader.onerror = () => {
      setIsReadingFile(false);
      setMediaUploadError(
        "Ocurrió un error al leer el archivo desde tu dispositivo.",
      );
    };
    reader.readAsDataURL(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    const mediaFile =
      files.find(
        (f) => f.type.startsWith("image/") || f.type.startsWith("video/"),
      ) || files[0];
    if (mediaFile) attachMediaFile(mediaFile);
  };

  const [showExtensionPanel, setShowExtensionPanel] = useState<boolean>(true);
  const [openPanelSections, setOpenPanelSections] = useState<
    Record<string, boolean>
  >({
    calendar: true,
    pipeline: true,
    tags: true,
    details: true,
    notes: true,
  });

  const togglePanelSection = (key: string) => {
    setOpenPanelSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const [calendarDate, setCalendarDate] = useState<string>("2026-08-20");
  const [calendarTime, setCalendarTime] = useState<string>("15:00");
  const [calendarNotification, setCalendarNotification] = useState<
    string | null
  >(null);

  const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
  const [suggestionsWait, startSuggestionsWait] = useRetryCountdown();
  const [aiSuggestions, setAiSuggestions] = useState<
    { label: string; text: string }[] | null
  >(null);
  const [aiReasoning, setAiReasoning] = useState<string>("");
  const [detectedSentiment, setDetectedSentiment] =
    useState<LeadSentiment | null>(null);

  const [summaryData, setSummaryData] = useState<{
    summary: string;
    keyIntent: string;
    suggestedNextAction: string;
  } | null>(null);
  const [summaryWait, startSummaryWait] = useRetryCountdown();
  const [isSummaryLoading, setIsSummaryLoading] = useState<boolean>(false);

  const activeConv =
    conversations.find((c) => c.id === activeConversationId) ||
    conversations[0];
  const activeMessages = activeConv ? messagesMap[activeConv.id] || [] : [];
  const contact = activeConv?.contact;
  // Overrides locales para reflejar cambios al instante en el panel
  const [contactOverrides, setContactOverrides] = useState<
    Record<
      string,
      { phone?: string | null; email?: string | null; dealValue?: number }
    >
  >({});

  const currentPhone =
    contact && contactOverrides[contact.id]?.phone !== undefined
      ? contactOverrides[contact.id].phone
      : contact?.phone || "";
  const currentEmail =
    contact && contactOverrides[contact.id]?.email !== undefined
      ? contactOverrides[contact.id].email
      : contact?.email || "";
  const currentDealValue =
    contact && contactOverrides[contact.id]?.dealValue !== undefined
      ? (contactOverrides[contact.id].dealValue as number)
      : (contact?.dealValue ?? 0);

  // --- Estado: Edición de Datos de Contacto (phone + email) ---
  const [isEditingDetails, setIsEditingDetails] = useState<boolean>(false);
  const [editPhone, setEditPhone] = useState<string>("");
  const [editEmail, setEditEmail] = useState<string>("");
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [isSavingDetails, setIsSavingDetails] = useState<boolean>(false);

  // --- Estado: Edición de Valor Estimado (dealValue con Enter) ---
  const [dealValueInput, setDealValueInput] = useState<string>("");
  const [isSavingDealValue, setIsSavingDealValue] = useState<boolean>(false);
  const [dealValueStatus, setDealValueStatus] = useState<
    "idle" | "saved" | "error"
  >("idle");

  // Sincroniza inputs cuando cambia el contacto activo
  useEffect(() => {
    if (!contact) return;
    setIsEditingDetails(false);
    setDetailsError(null);
    setEditPhone(currentPhone || "");
    setEditEmail(currentEmail || "");
    setDealValueInput(String(currentDealValue));
    setDealValueStatus("idle");
  }, [contact?.id, currentPhone, currentEmail, currentDealValue]);

  const handleOpenEditDetails = () => {
    setEditPhone((currentPhone || "").replace(/\D/g, "").slice(0, 9));
    setEditEmail(currentEmail || "");
    setDetailsError(null);
    setIsEditingDetails(true);
  };

  const handleSaveContactDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contact || isSavingDetails) return;

    const cleanPhone = editPhone.trim();
    const cleanEmail = editEmail.trim();

    // Validación: solo números y máximo 9 dígitos
    if (cleanPhone && !/^\d{1,9}$/.test(cleanPhone)) {
      setDetailsError(
        "El teléfono debe tener solo números y máximo 9 dígitos.",
      );
      return;
    }

    // Validación: formato de correo válido
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setDetailsError("Ingresa un correo electrónico con formato válido.");
      return;
    }

    setDetailsError(null);
    setIsSavingDetails(true);

    try {
      const response = await apiFetch(
        `/api/contacts/${encodeURIComponent(contact.id)}/details`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: cleanPhone || null,
            email: cleanEmail || null,
          }),
        },
      );
      const resData = await response.json();

      if (!response.ok || !resData.success) {
        setDetailsError(resData.error || "No se pudieron guardar los datos.");
        return;
      }

      const nextPhone = cleanPhone || null;
      const nextEmail = cleanEmail || null;

      setContactOverrides((prev) => ({
        ...prev,
        [contact.id]: {
          ...prev[contact.id],
          phone: nextPhone,
          email: nextEmail,
        },
      }));
      onUpdateContactDetails?.(contact.id, {
        phone: nextPhone,
        email: nextEmail,
      });
      setIsEditingDetails(false);
    } catch {
      setDetailsError("Error de conexión al actualizar los datos.");
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleSaveDealValue = async () => {
    if (!contact || isSavingDealValue) return;

    const numericValue = Number(dealValueInput);
    if (!Number.isFinite(numericValue) || numericValue < 0) {
      setDealValueStatus("error");
      return;
    }

    setIsSavingDealValue(true);
    setDealValueStatus("idle");

    try {
      const response = await apiFetch(
        `/api/contacts/${encodeURIComponent(contact.id)}/deal-value`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dealValue: numericValue }),
        },
      );
      const resData = await response.json();

      if (!response.ok || !resData.success) {
        setDealValueStatus("error");
        return;
      }

      setContactOverrides((prev) => ({
        ...prev,
        [contact.id]: {
          ...prev[contact.id],
          dealValue: numericValue,
        },
      }));
      onUpdateContactDealValue?.(contact.id, numericValue);
      setDealValueStatus("saved");
      setTimeout(() => setDealValueStatus("idle"), 2000);
    } catch {
      setDealValueStatus("error");
    } finally {
      setIsSavingDealValue(false);
    }
  };

  const openVideoPreview = (
    src: string,
    alt: string,
    trigger: HTMLButtonElement,
  ) => {
    trigger.parentElement?.querySelector("video")?.pause();
    setMediaPreview({ src, alt, type: "video" });
  };

  useEffect(() => {
    if (!mediaPreview) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMediaPreview(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mediaPreview]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (activeConversationId !== "") {
      setMobileStage("chat");
    } else {
      setMobileStage("list");
    }
  }, [activeConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeMessages]);

  const [isVoiceNoteLoading, setIsVoiceNoteLoading] = useState<boolean>(false);

  const quickRepliesScrollRef = useRef<HTMLDivElement>(null);
  const [hoverEdge, setHoverEdge] = useState<"left" | "right" | null>(null);

  const scrollQuickReplies = (direction: "left" | "right") => {
    const container = quickRepliesScrollRef.current;
    if (!container) return;
    container.scrollBy({
      left: direction === "left" ? -150 : 150,
      behavior: "smooth",
    });
  };

  const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);
  const [isDeletingMessage, setIsDeletingMessage] = useState<boolean>(false);
  const [deletedMessageIds, setDeletedMessageIds] = useState<Set<string>>(
    new Set(),
  );
  const [lastMessageOverrides, setLastMessageOverrides] = useState<
    Record<string, { text: string; time: string }>
  >({});

  // Limpia el override de borrado cuando entra o sale un mensaje nuevo en tiempo real
  useEffect(() => {
    setLastMessageOverrides((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const conv of conversations) {
        if (
          next[conv.id] &&
          (next[conv.id].text !== conv.lastMessage ||
            next[conv.id].time !== conv.lastMessageTime)
        ) {
          delete next[conv.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [conversations]);

  const handleQuickRepliesMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const edgeZone = 30;

    if (x < edgeZone) {
      setHoverEdge("left");
    } else if (x > rect.width - edgeZone) {
      setHoverEdge("right");
    } else {
      setHoverEdge(null);
    }
  };

  const filteredConversations = conversations.filter((c) => {
    const refChannels = getReferencedChannels(c.lastMessage);
    const hasFbTag =
      c.contact.tags?.includes("Facebook Lead") ||
      refChannels.includes("messenger");
    const hasIgTag =
      c.contact.tags?.includes("Instagram Lead") ||
      refChannels.includes("instagram");

    const matchesChannel =
      channelFilter === "all" ||
      c.channel === channelFilter ||
      (channelFilter === "messenger" &&
        (hasFbTag || c.channel === "messenger")) ||
      (channelFilter === "instagram" &&
        (hasIgTag || c.channel === "instagram"));

    const matchesSearch =
      !searchQuery ||
      c.contact.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.contact.tags.some((t) =>
        t.toLowerCase().includes(searchQuery.toLowerCase()),
      );

    return matchesChannel && matchesSearch;
  });

  // Contadores rápidos por canal para los filtros
  const channelCounts = conversations.reduce(
    (acc, c) => {
      const ref = getReferencedChannels(c.lastMessage);
      const isFb =
        c.contact.tags?.includes("Facebook Lead") ||
        ref.includes("messenger") ||
        c.channel === "messenger";
      const isIg =
        c.contact.tags?.includes("Instagram Lead") ||
        ref.includes("instagram") ||
        c.channel === "instagram";
      if (c.channel === "whatsapp") acc.whatsapp++;
      if (isIg) acc.instagram++;
      if (isFb) acc.messenger++;
      return acc;
    },
    { whatsapp: 0, instagram: 0, messenger: 0 },
  );

  const handleSend = () => {
    if (!inputText.trim() || !activeConv) return;
    setLastMessageOverrides((prev) => {
      if (!prev[activeConv.id]) return prev;
      const next = { ...prev };
      delete next[activeConv.id];
      return next;
    });
    onSendMessage(activeConv.id, inputText.trim(), false, undefined);
    setInputText("");
    setAiSuggestions(null);
  };

  const handleSendAttachedMedia = async () => {
    if (!attachedMedia || !activeConv || isSendingMedia) return;
    setIsSendingMedia(true);
    setMediaUploadError(null);

    setLastMessageOverrides((prev) => {
      if (!prev[activeConv.id]) return prev;
      const next = { ...prev };
      delete next[activeConv.id];
      return next;
    });

    try {
      await onSendMessage(activeConv.id, "", false, attachedMedia.dataUrl);
      setAttachedMedia(null);
      setShowAttachMenu(false);
    } catch {
      setMediaUploadError("No se pudo enviar el archivo. Inténtalo de nuevo.");
    } finally {
      setIsSendingMedia(false);
    }
  };

  const handleConfirmDeleteMessage = async () => {
    if (!messageToDelete || !activeConv) return;
    setIsDeletingMessage(true);

    // Toma "id" (ej. m_1791400448432) o "_id" (ej. 6ac69a022f147a829fc5165e)
    const targetId = messageToDelete.id || (messageToDelete as any)._id;

    try {
      const response = await apiFetch(
        `/api/messages?id=${encodeURIComponent(targetId)}`,
        { method: "DELETE" },
      );
      const resData = await response.json();

      if (resData.success) {
        // Oculta el mensaje inmediatamente en la UI
        setDeletedMessageIds((prev) => {
          const next = new Set(prev);
          if (messageToDelete.id) next.add(messageToDelete.id);
          if ((messageToDelete as any)._id)
            next.add((messageToDelete as any)._id);
          return next;
        });

        // Notifica al componente padre si pasó la prop onDeleteMessage
        if (onDeleteMessage) {
          onDeleteMessage(activeConv.id, targetId);
        }

        // 2. Actualiza el preview de la conversación en la barra lateral izquierda
        if (resData.lastMessage !== undefined && resData.lastMessage !== null) {
          setLastMessageOverrides((prev) => ({
            ...prev,
            [activeConv.id]: {
              text: resData.lastMessage,
              time: resData.lastMessageTime ?? activeConv.lastMessageTime,
            },
          }));
        }
        setMessageToDelete(null);
      } else {
        console.error("No se pudo eliminar el mensaje:", resData.error);
      }
    } catch (err) {
      console.error("Error al eliminar el mensaje:", err);
    } finally {
      setIsDeletingMessage(false);
    }
  };

  const handleExecuteQuickReply = (qr: QuickReply) => {
    if (!contact || !activeConv) return;
    const replacedText = qr.text
      .replace(/{nombre}/g, contact.name)
      .replace(/{empresa}/g, contact.company || "")
      .replace(/{canal}/g, contact.channel)
      .replace(/{agente}/g, activeConv.assignedAgent || "Asistente XIO");

    if (qr.imageUrl) {
      onSendMessage(activeConv.id, replacedText, false, qr.imageUrl);
    } else {
      setInputText(replacedText);
    }
  };

  const handleSendVoiceNote = async () => {
    if (!activeConv || !inputText.trim()) return;
    setIsVoiceNoteLoading(true);

    try {
      const response = await apiFetch("/api/ai/text-to-speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: inputText.trim() }),
      });

      const resData = await response.json();

      if (resData.success && resData.data?.audioUrl) {
        onSendMessage(
          activeConv.id,
          "🎙️ Nota de voz",
          false,
          resData.data.audioUrl,
        );
        setInputText("");
      } else if (resData.success && resData.data?.simulated) {
        onSendMessage(activeConv.id, `🎙️ [Simulado: ${resData.data.message}]`);
      } else {
        alert(
          resData.details ||
            resData.error ||
            "No se pudo generar la nota de voz.",
        );
      }
    } catch (err) {
      console.error("Error generating voice note:", err);
    } finally {
      setIsVoiceNoteLoading(false);
    }
  };

  const handleScheduleGoogleCalendar = () => {
    if (!contact) return;
    setCalendarNotification(
      `¡Cita agendada en Google Calendar para ${contact.name} el ${calendarDate} a las ${calendarTime}!`,
    );
    onSendMessage(
      activeConv.id,
      `📅 Hola ${contact.name}, he agendado nuestra reunión en Google Calendar para el ${calendarDate} a las ${calendarTime}. Te he enviado la invitación a tu correo.`,
    );
    setTimeout(() => setCalendarNotification(null), 4000);
  };

  const handleGenerateAiSmartReplies = async () => {
    if (!activeConv || !contact || suggestionsWait > 0) return;
    setIsAiLoading(true);

    try {
      const response = await apiFetch("/api/ai/smart-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationHistory: activeMessages.map((m) => ({
            sender: m.sender,
            text: m.text,
          })),
          contactName: contact.name,
          channel: contact.channel,
          stage: contact.stage,
        }),
      });

      const resData = await response.json();

      if (!resData.success && response.status === 429) {
        const retrySeconds =
          Number(resData.retryAfter) ||
          Number(response.headers.get("Retry-After")) ||
          1;
        startSuggestionsWait(retrySeconds);
      }

      if (resData.success && resData.data) {
        startSuggestionsWait(0);
        setAiSuggestions(resData.data.suggestedReplies || []);
        setAiReasoning(resData.data.reasoning || "");
        if (resData.data.sentiment) {
          setDetectedSentiment(resData.data.sentiment);
        }
      }
    } catch (err) {
      console.error("Error generating AI Smart Replies:", err);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleSummarizeConversation = async () => {
    if (!activeConv || !contact || summaryWait > 0) return;
    setIsSummaryLoading(true);

    try {
      const response = await apiFetch("/api/ai/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: activeMessages.map((m) => ({
            sender: m.sender,
            text: m.text,
          })),
          contactName: contact.name,
        }),
      });

      const resData = await response.json();

      if (!resData.success && response.status === 429) {
        const retrySeconds =
          Number(resData.retryAfter) ||
          Number(response.headers.get("Retry-After")) ||
          1;
        startSummaryWait(retrySeconds);
      }

      if (resData.success && resData.data) {
        startSummaryWait(0);
        setSummaryData(resData.data);
      }
    } catch (err) {
      console.error("Error summarizing conversation:", err);
    } finally {
      setIsSummaryLoading(false);
    }
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && tagInput.trim() && contact) {
      if (!contact.tags.includes(tagInput.trim())) {
        onUpdateContactTags(contact.id, [...contact.tags, tagInput.trim()]);
      }
      setTagInput("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (contact) {
      onUpdateContactTags(
        contact.id,
        contact.tags.filter((t) => t !== tagToRemove),
      );
    }
  };

  const getChannelBadge = (
    ch: SocialChannel,
    lastMessageText?: string,
    contactTags: string[] = [],
  ) => {
    const refChannels = lastMessageText
      ? getReferencedChannels(lastMessageText)
      : [];
    const isFromFbAd =
      contactTags.includes("Facebook Lead") ||
      refChannels.includes("messenger");
    const isFromIgAd =
      contactTags.includes("Instagram Lead") ||
      refChannels.includes("instagram");

    switch (ch) {
      case "whatsapp":
        return (
          <div className="flex items-center gap-1">
            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-300 font-extrabold rounded-full text-[10px] flex items-center gap-1 shadow-2xs">
              <MessageCircle className="w-2.5 h-2.5" /> WhatsApp
            </span>
            {isFromFbAd && (
              <span className="px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-300 font-black rounded-md text-[9px] flex items-center gap-0.5">
                <FacebookIcon className="w-2 h-2" /> Vía Facebook
              </span>
            )}
            {isFromIgAd && (
              <span className="px-1.5 py-0.5 bg-pink-50 text-pink-700 border border-pink-300 font-black rounded-md text-[9px] flex items-center gap-0.5">
                <Instagram className="w-2 h-2" /> Vía Instagram
              </span>
            )}
          </div>
        );
      case "messenger":
        return (
          <span className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-300 font-extrabold rounded-full text-[10px] flex items-center gap-1 shadow-2xs">
            <FacebookIcon className="w-2.5 h-2.5" /> Facebook
          </span>
        );
      case "instagram":
        return (
          <span className="px-2 py-0.5 bg-pink-50 text-pink-800 border border-pink-300 font-extrabold rounded-full text-[10px] flex items-center gap-1 shadow-2xs">
            <Instagram className="w-2.5 h-2.5" /> Instagram
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 bg-slate-100 text-slate-800 font-bold rounded-full text-[10px] flex items-center gap-1">
            <Mail className="w-2.5 h-2.5" /> Email
          </span>
        );
    }
  };

  const getSentimentBadge = (sentiment: LeadSentiment) => {
    switch (sentiment) {
      case "positive":
        return (
          <span className="px-2.5 py-0.5 bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-extrabold rounded-full shadow-2xs flex items-center gap-1">
            <Flame className="w-2.5 h-2.5" /> Positivo
          </span>
        );
      case "urgent":
        return (
          <span className="px-2.5 py-0.5 bg-amber-50 border border-amber-300 text-amber-800 text-[10px] font-extrabold rounded-full shadow-2xs flex items-center gap-1">
            <Zap className="w-2.5 h-2.5" /> Urgente
          </span>
        );
      case "churn_risk":
        return (
          <span className="px-2.5 py-0.5 bg-rose-50 border border-rose-300 text-rose-800 text-[10px] font-extrabold rounded-full shadow-2xs flex items-center gap-1">
            <AlertTriangle className="w-2.5 h-2.5" /> Riesgo Churn
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 bg-slate-100 border border-slate-300 text-slate-700 text-[10px] font-bold rounded-full shadow-2xs flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" /> Neutral
          </span>
        );
    }
  };

  const activeRefChannels = activeConv
    ? getReferencedChannels(activeConv.lastMessage)
    : [];
  const isActiveFbAd =
    contact?.tags?.includes("Facebook Lead") ||
    activeRefChannels.includes("messenger");
  const isActiveIgAd =
    contact?.tags?.includes("Instagram Lead") ||
    activeRefChannels.includes("instagram");

  const channelDisplayName = isActiveFbAd
    ? "Facebook"
    : isActiveIgAd
      ? "Instagram"
      : contact?.channel === "messenger"
        ? "Facebook"
        : contact?.channel || "WhatsApp";
  return (
    <div className="flex-1 flex overflow-hidden bg-slate-100 font-sans">
      {/* COLUMN 1: Conversation List & Filters */}
      <div
        className={`${mobileStage === "list" ? "flex" : "hidden"} lg:flex w-full lg:w-80 border-r border-slate-200/90 bg-white flex-col shrink-0 shadow-sm z-10`}
      >
        <div className="p-2.5 border-b border-slate-200/80 bg-gradient-to-b from-slate-50 to-slate-100/60">
          <div className="grid grid-cols-2 gap-2 text-sm">
            {/* TODOS */}
            <button
              onClick={() => setChannelFilter("all")}
              className={`min-h-11 px-3 py-2 rounded-xl font-bold flex items-center justify-between cursor-pointer transition-all border ${
                channelFilter === "all"
                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                  : "bg-white text-slate-600 border-slate-200/80 hover:bg-slate-100"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Todos</span>
              </span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                  channelFilter === "all"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {conversations.length}
              </span>
            </button>

            {/* WHATSAPP */}
            <button
              onClick={() => setChannelFilter("whatsapp")}
              className={`min-h-11 px-3 py-2 rounded-xl font-bold flex items-center justify-between cursor-pointer transition-all border ${
                channelFilter === "whatsapp"
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-xs shadow-emerald-700/15"
                  : "bg-white text-emerald-700 border-emerald-200/80 hover:bg-emerald-50/70"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>WhatsApp</span>
              </span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                  channelFilter === "whatsapp"
                    ? "bg-white/20 text-white"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {channelCounts.whatsapp}
              </span>
            </button>

            {/* INSTAGRAM */}
            <button
              onClick={() => setChannelFilter("instagram")}
              className={`min-h-11 px-3 py-2 rounded-xl font-bold flex items-center justify-between cursor-pointer transition-all border ${
                channelFilter === "instagram"
                  ? "bg-pink-600 text-white border-pink-600 shadow-xs shadow-pink-700/15"
                  : "bg-white text-pink-700 border-pink-200/80 hover:bg-pink-50/70"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Instagram className="w-3.5 h-3.5 shrink-0" />
                <span>Instagram</span>
              </span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                  channelFilter === "instagram"
                    ? "bg-white/20 text-white"
                    : "bg-pink-50 text-pink-700"
                }`}
              >
                {channelCounts.instagram}
              </span>
            </button>

            {/* FACEBOOK */}
            <button
              onClick={() => setChannelFilter("messenger")}
              className={`min-h-11 px-3 py-2 rounded-xl font-bold flex items-center justify-between cursor-pointer transition-all border ${
                channelFilter === "messenger"
                  ? "bg-blue-600 text-white border-blue-600 shadow-xs shadow-blue-700/15"
                  : "bg-white text-blue-700 border-blue-200/80 hover:bg-blue-50/70"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <FacebookIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Facebook</span>
              </span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                  channelFilter === "messenger"
                    ? "bg-white/20 text-white"
                    : "bg-blue-50 text-blue-700"
                }`}
              >
                {channelCounts.messenger}
              </span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 scrollbar-thin">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              <MessageSquare className="w-6 h-6 mx-auto mb-1" />
              No hay conversaciones en este filtro.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = activeConv && activeConv.id === conv.id;
              const refChannels = getReferencedChannels(conv.lastMessage);
              const isFbAd =
                conv.contact.tags?.includes("Facebook Lead") ||
                refChannels.includes("messenger");
              const isIgAd =
                conv.contact.tags?.includes("Instagram Lead") ||
                refChannels.includes("instagram");

              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    setLoadingConvId(conv.id);
                    onSelectConversation(conv.id);
                    setMobileStage("chat");
                    setTimeout(() => setLoadingConvId(null), 800);
                  }}
                  className={`p-3.5 flex items-start gap-3 cursor-pointer transition-all relative ${
                    isSelected
                      ? "bg-gradient-to-r from-emerald-50/95 to-teal-50/40 border-l-4 border-emerald-600 shadow-xs"
                      : "hover:bg-slate-50/90"
                  }`}
                >
                  <div className="relative shrink-0">
                    <img
                      src={
                        conv.contact.avatar ||
                        "https://cdn-icons-png.flaticon.com/512/149/149071.png"
                      }
                      alt={conv.contact.name}
                      className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shadow-2xs"
                    />

                    {/* Badge del canal en la esquina de la foto */}
                    <span className="absolute -bottom-1 -right-1 w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-2xs border border-slate-100">
                      {isFbAd || conv.channel === "messenger" ? (
                        <FacebookIcon className="w-2.5 h-2.5 text-blue-600" />
                      ) : isIgAd || conv.channel === "instagram" ? (
                        <Instagram className="w-2.5 h-2.5 text-pink-600" />
                      ) : (
                        <MessageCircle className="w-2.5 h-2.5 text-emerald-600" />
                      )}
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h4 className="font-extrabold text-xs text-slate-900 truncate">
                          {conv.contact.name}
                        </h4>
                        {isFbAd && (
                          <span className="px-1 py-0.2 bg-blue-50 text-blue-700 border border-blue-200 text-[8px] font-black rounded shrink-0">
                            Facebook
                          </span>
                        )}
                        {isIgAd && (
                          <span className="px-1 py-0.2 bg-pink-50 text-pink-700 border border-pink-200 text-[8px] font-black rounded shrink-0">
                            Instagram
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                        {lastMessageOverrides[conv.id]?.time ??
                          conv.lastMessageTime}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 truncate mb-1.5 font-medium">
                      {lastMessageOverrides[conv.id]?.text ?? conv.lastMessage}
                    </p>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {getSentimentBadge(conv.contact.sentiment)}
                      {conv.unreadCount > 0 && (
                        <span className="ml-auto px-2 py-0.5 bg-emerald-600 text-white text-[10px] font-extrabold rounded-full animate-bounce shadow-2xs">
                          {conv.unreadCount} nuevo
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* COLUMN 2: Central WhatsApp Style Chat Canvas */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`${mobileStage === "chat" ? "flex" : "hidden"} lg:flex relative flex-1 flex-col bg-white min-w-0 border-r border-slate-200 shadow-xs`}
      >
        {isDragging && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-emerald-50/95 border-2 border-dashed border-emerald-500 pointer-events-none">
            <Paperclip className="w-10 h-10 text-emerald-600 mb-2 animate-bounce" />
            <p className="text-sm font-extrabold text-emerald-800">
              Suelta la foto o el video aquí para previsualizarlo
            </p>
            <p className="text-xs text-emerald-600 mt-1 font-medium">
              Imágenes hasta {MAX_IMAGE_SIZE_MB} MB • Videos hasta{" "}
              {MAX_VIDEO_SIZE_MB} MB
            </p>
          </div>
        )}
        {activeConv && contact ? (
          <>
            {/* Active Chat Header */}
            <div className="min-h-16 px-3 sm:px-5 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shadow-2xs">
              <div className="flex items-center gap-2 md:gap-3 min-w-0">
                <button
                  onClick={() => {
                    const params = new URLSearchParams(searchParams);
                    params.delete("id");
                    router.replace(`${pathname}?${params.toString()}`);
                    setMobileStage("list");
                  }}
                  className="lg:hidden min-h-11 min-w-11 flex items-center justify-center -ml-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
                  aria-label="Volver a conversaciones"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <div className="relative shrink-0">
                  <img
                    src={
                      contact.avatar ||
                      "https://cdn-icons-png.flaticon.com/512/149/149071.png"
                    }
                    alt={contact.name}
                    className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shadow-xs"
                  />
                  <span className="w-3.5 h-3.5 bg-white rounded-full absolute -top-0.5 -right-0.5 border border-slate-200 flex items-center justify-center shadow-2xs">
                    {isActiveFbAd || contact.channel === "messenger" ? (
                      <MessageSquare className="w-2 h-2 text-blue-600" />
                    ) : isActiveIgAd || contact.channel === "instagram" ? (
                      <Instagram className="w-2 h-2 text-pink-600" />
                    ) : (
                      <span className="w-2 h-2 bg-emerald-500 rounded-full" />
                    )}
                  </span>
                </div>
                <div className="min-w-0 overflow-hidden">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="font-extrabold text-sm text-slate-900 truncate min-w-0">
                      {contact.name}
                    </h3>
                    {getChannelBadge(
                      contact.channel,
                      activeConv.lastMessage,
                      contact.tags,
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-medium flex items-center gap-1 min-w-0 overflow-hidden whitespace-nowrap">
                    <span className="flex items-center gap-1 truncate min-w-0">
                      <Building2 className="w-3 h-3 shrink-0" />{" "}
                      <span className="truncate">
                        {contact.company || "Empresa"}
                      </span>
                    </span>
                    <span className="text-slate-300 hidden lg:inline shrink-0">
                      •
                    </span>
                    <span className="text-emerald-600 font-bold hidden lg:inline-flex items-center gap-1 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>{" "}
                      En línea
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    setShowExtensionPanel((prev) => !prev);
                    setMobileStage("info");
                  }}
                  className={`flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs ${
                    showExtensionPanel
                      ? "bg-slate-900 text-white shadow-slate-900/20"
                      : "bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100"
                  }`}
                  title="Muestra u oculta la barra lateral de la Extensión XIO"
                >
                  <Chrome className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Extensión XIO</span>
                </button>
              </div>
            </div>

            {/* Banner de Error de Peso o Formato de Archivo */}
            {mediaUploadError && (
              <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-xs font-extrabold text-rose-800 flex items-center justify-between gap-2 animate-fadeIn">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{mediaUploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaUploadError(null)}
                  className="text-rose-500 hover:text-rose-800 p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Estado de lectura del archivo desde PC / Drag / Paste */}
            {isReadingFile && (
              <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-extrabold text-emerald-800 flex items-center gap-2.5">
                <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
                <span>Procesando archivo para vista previa...</span>
              </div>
            )}

            {/* VISTA PREVIA ESTILO WHATSAPP WEB (Cubre el hilo de mensajes cuando hay foto/video seleccionado) */}
            {attachedMedia && (
              <div className="absolute inset-x-0 bottom-0 top-[61px] z-30 flex flex-col bg-[#e9edef] animate-fadeIn">
                {/* Barra superior: Botón Cerrar/Cancelar + Info del archivo */}
                <div className="h-14 px-4 bg-[#f0f2f5] border-b border-slate-200 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={isSendingMedia}
                      onClick={() => setAttachedMedia(null)}
                      title="Cancelar envío"
                      aria-label="Cancelar envío"
                      className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-800 truncate">
                        {attachedMedia.name}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500">
                        {attachedMedia.type === "video" ? "Video" : "Imagen"} •{" "}
                        {attachedMedia.sizeMB}
                      </p>
                    </div>
                  </div>

                  {isSendingMedia && (
                    <div className="flex items-center gap-2 px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-extrabold">
                      <div className="w-3.5 h-3.5 border-2 border-emerald-700 border-t-transparent rounded-full animate-spin" />
                      <span>
                        Subiendo y enviando{" "}
                        {attachedMedia.type === "video" ? "video" : "imagen"}...
                      </span>
                    </div>
                  )}
                </div>

                {/* Lienzo central de previsualización */}
                <div className="flex-1 flex items-center justify-center p-6 overflow-hidden">
                  {attachedMedia.type === "video" ? (
                    <video
                      src={attachedMedia.dataUrl}
                      controls
                      className="max-h-full max-w-full rounded-xl shadow-lg bg-black object-contain"
                    />
                  ) : (
                    <img
                      src={attachedMedia.dataUrl}
                      alt={attachedMedia.name}
                      className="max-h-full max-w-full rounded-xl shadow-lg object-contain select-none"
                    />
                  )}
                </div>

                {/* Barra inferior estilo WhatsApp Web con botón de cancelar y botón flotante de Enviar */}
                <div className="h-20 px-6 bg-[#f0f2f5] border-t border-slate-200 flex items-center justify-between shrink-0">
                  <button
                    type="button"
                    disabled={isSendingMedia}
                    onClick={() => setAttachedMedia(null)}
                    className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="button"
                    disabled={isSendingMedia}
                    onClick={handleSendAttachedMedia}
                    aria-label="Enviar archivo"
                    title="Enviar archivo"
                    className="w-12 h-12 rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-lg transition-all cursor-pointer active:scale-95 disabled:opacity-60"
                  >
                    {isSendingMedia ? (
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Send className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {(summaryWait > 0 || suggestionsWait > 0) && (
              <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs font-bold text-red-800 space-y-0.5">
                {summaryWait > 0 && (
                  <p className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    Resumen IA: límite de solicitudes excedido. Reintenta en{" "}
                    {summaryWait}s.
                  </p>
                )}
                {suggestionsWait > 0 && (
                  <p className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    Respuestas IA: límite de solicitudes excedido. Reintenta en{" "}
                    {suggestionsWait}s.
                  </p>
                )}
              </div>
            )}

            {calendarNotification && (
              <div className="p-3 bg-emerald-100 border-b border-emerald-300 text-emerald-900 text-xs font-extrabold flex items-center gap-2 animate-fadeIn">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{calendarNotification}</span>
              </div>
            )}

            {summaryData && (
              <div className="p-4 bg-gradient-to-r from-emerald-50 to-teal-50 border-b border-emerald-200 text-xs text-slate-800 flex items-start justify-between shadow-2xs">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 font-extrabold text-emerald-900">
                    <Sparkles className="w-4 h-4" />
                    <span>Resumen Ejecutivo IA (XIO + {AI_MODEL_NAME}):</span>
                  </div>
                  <p className="text-slate-700 leading-relaxed font-medium bg-white/60 p-2 rounded-xl border border-emerald-100">
                    {summaryData.summary}
                  </p>
                  <div className="flex items-center gap-4 text-[11px] text-slate-700 pt-0.5">
                    <span className="flex items-center gap-1">
                      <Target className="w-3 h-3" />{" "}
                      <strong>Intención Principal:</strong>{" "}
                      {summaryData.keyIntent}
                    </span>
                    <span className="flex items-center gap-1">
                      <ArrowRight className="w-3 h-3" />{" "}
                      <strong>Siguiente Acción:</strong>{" "}
                      {summaryData.suggestedNextAction}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setSummaryData(null)}
                  aria-label="Cerrar resumen ejecutivo IA"
                  className="text-slate-400 hover:text-slate-700 px-2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {aiSuggestions && aiSuggestions.length > 0 && (
              <div className="p-3.5 bg-gradient-to-r from-emerald-50/95 via-teal-50/95 to-slate-50 border-b border-emerald-200 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <Zap className="w-4 h-4" />
                    Sugerencias Inteligentes Gemini IA (Haz clic para usar):
                  </span>
                  {aiReasoning && (
                    <span className="text-[11px] text-emerald-800 italic font-medium flex items-center gap-1">
                      <Lightbulb className="w-3 h-3" /> {aiReasoning}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {aiSuggestions.map((sug, idx) => (
                    <button
                      key={idx}
                      onClick={() => setInputText(sug.text)}
                      className="p-3 bg-white hover:bg-emerald-50 border border-emerald-200 hover:border-emerald-400 rounded-2xl text-left text-xs transition-all shadow-xs group cursor-pointer hover:scale-[1.02]"
                    >
                      <div className="font-extrabold text-emerald-900 text-[11px] mb-1 flex items-center gap-1">
                        <span>
                          {idx === 0 ? (
                            <Smile className="w-3.5 h-3.5" />
                          ) : idx === 1 ? (
                            <Briefcase className="w-3.5 h-3.5" />
                          ) : (
                            <Target className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span>{sug.label}</span>
                      </div>
                      <p className="text-slate-700 text-[11px] line-clamp-2 font-medium">
                        "{sug.text}"
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Message Thread */}
            <div className="relative flex-1 p-5 overflow-y-auto space-y-3.5 bg-[#efeae2]/60 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px]">
              {loadingConvId && (
                <div className="absolute inset-0 flex items-center justify-center z-20">
                  <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                </div>
              )}
              {activeMessages
                .filter(
                  (msg) =>
                    !deletedMessageIds.has(msg.id) &&
                    !deletedMessageIds.has((msg as any)._id),
                )
                .map((msg) => {
                  const isAgent =
                    msg.sender === "agent" || msg.sender === "bot";
                  const isClient = msg.sender === "contact";

                  return (
                    <div
                      key={msg.id || (msg as any)._id}
                      className={`group flex flex-col ${isAgent ? "items-end" : "items-start"}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 text-[10px] text-slate-500 font-semibold px-1">
                        <span className="flex items-center gap-1">
                          {msg.senderName ? (
                            msg.senderName
                          ) : isAgent ? (
                            <>
                              <Headset className="w-2.5 h-2.5" /> Asesor XIO
                            </>
                          ) : (
                            contact.name
                          )}
                        </span>
                        <span>•</span>
                        <span>{msg.timestamp}</span>
                        {msg.aiGenerated && (
                          <span className="px-1.5 py-0.2 bg-emerald-200 text-emerald-900 font-extrabold rounded-md shadow-2xs flex items-center gap-1">
                            <Sparkles className="w-2.5 h-2.5" /> Bot IA
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 max-w-full">
                        <div
                          className={`max-w-md rounded-2xl p-3.5 text-xs leading-relaxed shadow-sm transition-all ${
                            isAgent
                              ? "bg-[#dcf8c6] text-slate-900 rounded-tr-xs border border-emerald-300/80 shadow-emerald-900/5"
                              : "bg-white text-slate-800 border border-slate-200/90 rounded-tl-xs shadow-slate-900/5"
                          }`}
                        >
                          {msg.hasMedia && msg.media && (
                            <>
                              {msg.mediaType === "image" && (
                                <div className="mb-2 rounded-xl overflow-hidden border border-black/10 bg-black/5 shadow-2xs">
                                  <button
                                    type="button"
                                    aria-label={`Ampliar ${msg.media.filename || "imagen"}`}
                                    onClick={() =>
                                      setMediaPreview({
                                        src: `data:${msg.media.mimetype};base64,${msg.media.data}`,
                                        alt: msg.media.filename || "Imagen",
                                        type: "image",
                                      })
                                    }
                                    className="block w-full cursor-zoom-in"
                                  >
                                    <img
                                      src={`data:${msg.media.mimetype};base64,${msg.media.data}`}
                                      alt={msg.media.filename || "Imagen"}
                                      className="w-full max-h-60 object-cover hover:opacity-95 transition-opacity"
                                    />
                                  </button>
                                </div>
                              )}
                              {msg.mediaType === "video" && (
                                <div className="relative mb-2 rounded-xl overflow-hidden border border-black/10 bg-black/5 shadow-2xs">
                                  <video
                                    src={`data:${msg.media.mimetype};base64,${msg.media.data}`}
                                    controls
                                    className="w-full max-h-60 object-contain"
                                  />
                                  <button
                                    type="button"
                                    aria-label={`Ampliar ${msg.media.filename || "video"}`}
                                    onClick={(event) =>
                                      openVideoPreview(
                                        `data:${msg.media.mimetype};base64,${msg.media.data}`,
                                        msg.media.filename || "Video",
                                        event.currentTarget,
                                      )
                                    }
                                    className="absolute right-2 top-2 rounded-lg bg-black/65 p-2 text-white transition-colors hover:bg-black/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                  >
                                    <Maximize2 className="h-4 w-4" />
                                  </button>
                                </div>
                              )}
                              {msg.mediaType === "audio" && (
                                <div className="mb-2">
                                  <VoiceNotePlayer
                                    src={`data:${msg.media.mimetype};base64,${msg.media.data}`}
                                  />
                                </div>
                              )}
                              {msg.mediaType === "document" && (
                                <div className="mb-2 p-3 bg-slate-100 rounded-xl border border-slate-200 flex items-center gap-3">
                                  <FileText className="w-8 h-8 text-slate-500 shrink-0" />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold text-slate-800 truncate">
                                      {msg.media.filename || "Documento"}
                                    </p>
                                    <p className="text-[10px] text-slate-500">
                                      {msg.media.mimetype}
                                    </p>
                                  </div>
                                  <a
                                    href={`data:${msg.media.mimetype};base64,${msg.media.data}`}
                                    download={msg.media.filename || "documento"}
                                    className="px-2 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-lg text-[10px] font-bold transition-colors"
                                  >
                                    Descargar
                                  </a>
                                </div>
                              )}
                              {msg.mediaType === "sticker" && (
                                <div className="mb-2">
                                  <img
                                    src={`data:${msg.media.mimetype};base64,${msg.media.data}`}
                                    alt="Sticker"
                                    className="w-32 h-32 object-contain"
                                  />
                                </div>
                              )}
                            </>
                          )}

                          {msg.mediaUrl &&
                            !msg.hasMedia &&
                            (msg.mediaUrl.startsWith("data:audio/") ? (
                              <div className="mb-2">
                                <VoiceNotePlayer src={msg.mediaUrl} />
                              </div>
                            ) : msg.mediaType === "video" ||
                              msg.mediaUrl.startsWith("data:video/") ? (
                              <div className="relative mb-2 rounded-xl overflow-hidden border border-black/10 bg-black/5 shadow-2xs">
                                <video
                                  src={msg.mediaUrl}
                                  controls
                                  className="w-full max-h-60 object-contain"
                                />
                                <button
                                  type="button"
                                  aria-label="Ampliar video adjunto"
                                  onClick={(event) =>
                                    openVideoPreview(
                                      msg.mediaUrl,
                                      "Video adjunto",
                                      event.currentTarget,
                                    )
                                  }
                                  className="absolute right-2 top-2 rounded-lg bg-black/65 p-2 text-white transition-colors hover:bg-black/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                >
                                  <Maximize2 className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="mb-2 rounded-xl overflow-hidden border border-black/10 bg-black/5 shadow-2xs">
                                <button
                                  type="button"
                                  aria-label="Ampliar imagen adjunta"
                                  onClick={() =>
                                    msg.mediaUrl &&
                                    setMediaPreview({
                                      src: msg.mediaUrl,
                                      alt: "Imagen adjunta",
                                      type: "image",
                                    })
                                  }
                                  className="block w-full cursor-zoom-in"
                                >
                                  <img
                                    src={msg.mediaUrl}
                                    alt="Adjunto"
                                    className="w-full max-h-60 object-cover hover:opacity-95 transition-opacity"
                                  />
                                </button>
                              </div>
                            ))}

                          {msg.text && (
                            <p className="whitespace-pre-line leading-relaxed font-medium">
                              {msg.text}
                            </p>
                          )}

                          <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-400 mt-1.5 font-medium">
                            <span>{msg.timestamp}</span>
                            {isAgent && (
                              <CheckCheck className="w-3 h-3 text-emerald-700" />
                            )}
                          </div>
                        </div>

                        {/* Botón de eliminar: SOLO se renderiza cuando sender === "contact" */}
                        {isClient && (
                          <button
                            type="button"
                            onClick={() => setMessageToDelete(msg)}
                            title="Eliminar mensaje del cliente"
                            aria-label="Eliminar mensaje del cliente"
                            className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1.5 bg-white/90 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200/80 hover:border-rose-200 rounded-xl shadow-2xs transition-all cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Templates Bar & Composer */}
            <div className="p-3 border-t border-slate-200 bg-white space-y-2 shadow-xs">
              {/* Barra Superior de Respuestas Rápidas por Categoría */}
              <QuickRepliesBar
                quickReplies={quickReplies}
                onExecute={handleExecuteQuickReply}
                onOpenModal={() => setIsQuickRepliesModalOpen(true)}
              />

              {/* Caja de Texto Principal (Composer) */}
              <div className="relative flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-2 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 transition-all shadow-inner">
                {/* Input de archivo oculto para foto y video */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) attachMediaFile(file);
                    e.target.value = "";
                  }}
                />

                {/* Popover limpio al dar clic en el Clip: Solo "Subir desde PC" */}
                {showAttachMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setShowAttachMenu(false)}
                    />
                    <div className="absolute bottom-full left-0 mb-2 z-30 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 min-w-[210px] animate-fadeIn">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          fileInputRef.current?.click();
                        }}
                        className="w-full px-3 py-2.5 hover:bg-emerald-50 text-slate-800 hover:text-emerald-900 rounded-xl text-xs font-extrabold flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <FolderOpen className="w-4 h-4" />
                        </div>
                        <div className="text-left">
                          <p className="text-xs font-extrabold leading-tight">
                            Subir desde PC
                          </p>
                          <p className="text-[10px] text-slate-500 font-medium">
                            Fotos ({MAX_IMAGE_SIZE_MB}MB) o Videos (
                            {MAX_VIDEO_SIZE_MB}MB)
                          </p>
                        </div>
                      </button>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowAttachMenu((prev) => !prev)}
                  title="Adjuntar foto o video"
                  aria-label="Adjuntar foto o video"
                  className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                    showAttachMenu || attachedMedia
                      ? "bg-emerald-100 text-emerald-700"
                      : "text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
                  }`}
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  onPaste={(e) => {
                    const files = Array.from(e.clipboardData.files);
                    if (files.length === 0) return;
                    const mediaFile =
                      files.find(
                        (f) =>
                          f.type.startsWith("image/") ||
                          f.type.startsWith("video/"),
                      ) || files[0];
                    if (mediaFile) {
                      e.preventDefault();
                      attachMediaFile(mediaFile);
                    }
                  }}
                  placeholder={`Escribe un mensaje (${channelDisplayName}) para ${contact.name}...`}
                  rows={2}
                  className="min-h-11 flex-1 bg-transparent text-sm text-slate-800 focus:outline-none resize-none px-1 font-medium"
                />

                {/* Botón de Nota de Voz IA integrado directamente en el Composer */}
                <button
                  type="button"
                  onClick={handleSendVoiceNote}
                  disabled={isVoiceNoteLoading || !inputText.trim()}
                  title="Convertir el texto escrito en Nota de Voz de WhatsApp"
                  aria-label="Enviar como nota de voz"
                  className="min-h-11 min-w-11 p-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl transition-all disabled:opacity-40 cursor-pointer shrink-0 flex items-center gap-1 text-[11px] font-bold"
                >
                  <Mic
                    className={`w-4 h-4 ${
                      isVoiceNoteLoading
                        ? "animate-pulse text-rose-600"
                        : "text-emerald-700"
                    }`}
                  />
                  <span className="hidden xl:inline">
                    {isVoiceNoteLoading ? "Generando..." : "Audio"}
                  </span>
                </button>

                {/* Botón Enviar Mensaje de Texto */}
                <button
                  onClick={handleSend}
                  disabled={!inputText.trim()}
                  aria-label="Enviar mensaje"
                  className="min-h-11 min-w-11 p-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl transition-all disabled:opacity-40 cursor-pointer shadow-md shadow-emerald-700/20 active:scale-95 shrink-0 flex items-center justify-center"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs">
            <MessageSquare className="w-9 h-9 mb-2" />
            <span className="font-bold text-slate-600 text-sm">
              Selecciona una conversación para comenzar
            </span>
          </div>
        )}
      </div>

      {/* COLUMN 3: Right Sidepanel (XIO Extension & Contact CRM Info) */}
      {contact && (showExtensionPanel || mobileStage === "info") && (
        <div
          className={`${mobileStage === "info" ? "flex" : "hidden"} ${showExtensionPanel ? "lg:flex" : "lg:hidden"} min-h-0 w-full lg:w-80 bg-white border-l border-slate-200 flex-col shrink-0 overflow-y-auto pb-[env(safe-area-inset-bottom)] shadow-sm`}
        >
          <div className="p-4 border-b border-slate-200 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMobileStage("chat")}
                className="lg:hidden p-1 -ml-1.5 mr-0.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
                aria-label="Volver al chat"
              >
                <ChevronLeft className="w-4.5 h-4.5" />
              </button>
              <Chrome className="w-4 h-4" />
              <span className="font-extrabold text-xs tracking-wide text-emerald-300">
                Extensión XIO
              </span>
            </div>
            <span className="px-2.5 py-0.5 bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold rounded-full border border-emerald-500/30 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>{" "}
              v3.4 Activa
            </span>
          </div>

          <div className="p-3.5 border-b border-slate-200 bg-slate-50/80">
            <button
              type="button"
              onClick={() => setIsQuickRepliesModalOpen(true)}
              className="w-full py-2.5 px-3 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-2xl text-xs font-extrabold text-slate-800 flex items-center justify-between transition-all shadow-xs group cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Zap className="w-3.5 h-3.5" />
                </div>
                <span className="group-hover:text-emerald-950">
                  Respuestas Rápidas
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-900 text-[10px] font-extrabold rounded-full border border-emerald-200">
                  {quickReplies.length} Botones
                </span>
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600" />
              </div>
            </button>
          </div>

          <div className="p-5 border-b border-slate-200 text-center bg-gradient-to-b from-slate-50/60 to-white">
            <img
              src={
                contact.avatar ||
                "https://cdn-icons-png.flaticon.com/512/149/149071.png"
              }
              alt={contact.name}
              className="w-16 h-16 rounded-2xl object-cover mx-auto mb-2 border-2 border-emerald-300 shadow-md"
            />
            <h3 className="font-extrabold text-sm text-slate-900">
              {contact.name}
            </h3>
            <p className="text-xs text-slate-500 font-medium mb-3 flex items-center justify-center gap-1">
              <Building2 className="w-3 h-3" />{" "}
              {contact.company || "InnovateTech Latin America"}
            </p>

            <div className="flex items-center justify-center gap-2 flex-wrap">
              {getSentimentBadge(contact.sentiment)}
              <span className="px-2.5 py-0.5 bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-extrabold rounded-full shadow-2xs flex items-center gap-1">
                <Star className="w-2.5 h-2.5" /> Score IA: {contact.leadScore}
                /100 <Flame className="w-2.5 h-2.5" />
              </span>
            </div>
          </div>

          <CollapsibleSection
            title="Agendar en Google Calendar"
            icon={<Calendar className="w-3.5 h-3.5" />}
            sectionKey="calendar"
            isOpen={openPanelSections.calendar}
            onToggle={() => togglePanelSection("calendar")}
            bgClassName="bg-emerald-50/25"
            headerExtra={
              <span className="text-[10px] text-emerald-800 font-extrabold bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                <RefreshCw className="w-2.5 h-2.5" /> Sincronización
              </span>
            }
          >
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 mb-1 font-bold flex items-center gap-1">
                  <Calendar className="w-2.5 h-2.5" /> Fecha:
                </span>
                <input
                  type="date"
                  value={calendarDate}
                  onChange={(e) => setCalendarDate(e.target.value)}
                  className="min-h-11 w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 mb-1 font-bold flex items-center gap-1">
                  <Clock className="w-2.5 h-2.5" /> Hora:
                </span>
                <input
                  type="time"
                  value={calendarTime}
                  onChange={(e) => setCalendarTime(e.target.value)}
                  className="min-h-11 w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                onClick={handleScheduleGoogleCalendar}
                className="w-full py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold rounded-xl text-xs transition-all cursor-pointer shadow-sm shadow-emerald-700/20 flex items-center justify-center gap-1.5 active:scale-98"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Sincronizar y Notificar en Chat</span>
                <Rocket className="w-3.5 h-3.5" />
              </button>

              <a
                href={`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
                  `Reunión Demo / Asesoría: ${contact.name} - XIO`,
                )}&dates=${calendarDate.replace(/-/g, "")}T${calendarTime.replace(
                  /:/g,
                  "",
                )}00/${calendarDate.replace(/-/g, "")}T${calendarTime.replace(
                  /:/g,
                  "",
                )}00&details=${encodeURIComponent(
                  `Reunión agendada vía XIO.\nCliente: ${contact.name}\nEmpresa: ${
                    contact.company || "N/A"
                  }\nTel/WhatsApp: ${contact.phone || contact.handle}\nEmail: ${
                    contact.email || "N/A"
                  }\nNotas: ${contact.notes || ""}`,
                )}&location=${encodeURIComponent(
                  "Google Meet / WhatsApp Video",
                )}${contact.email ? `&add=${encodeURIComponent(contact.email)}` : ""}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2 bg-white hover:bg-slate-100 border border-slate-200 hover:border-slate-300 text-slate-700 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1 text-center shadow-2xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir en Google Calendar Web</span>
              </a>
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="Etapa del Funnel (XIO)"
            icon={<TrendingUp className="w-3.5 h-3.5" />}
            sectionKey="pipeline"
            isOpen={openPanelSections.pipeline}
            onToggle={() => togglePanelSection("pipeline")}
          >
            <select
              value={contact.stage}
              onChange={(e) =>
                onUpdateContactStage(
                  contact.id,
                  e.target.value as PipelineStage,
                )
              }
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 shadow-2xs"
            >
              <option value="lead">Prospecto Inicial (Lead)</option>
              <option value="qualified">Lead Cualificado</option>
              <option value="negotiation">En Negociación / Cotización</option>
              <option value="closed_won">Venta Cerrada (Ganada)</option>
              <option value="closed_lost">Perdida</option>
            </select>

            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <span className="text-slate-500 font-semibold flex items-center gap-1 shrink-0">
                <Coins className="w-3.5 h-3.5 text-amber-500" /> Valor Estimado:
              </span>
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 rounded-xl px-2 py-1 transition-all">
                <span className="font-black text-emerald-600 text-xs">S/</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={dealValueInput}
                  disabled={isSavingDealValue}
                  onChange={(e) => {
                    setDealValueInput(e.target.value);
                    if (dealValueStatus !== "idle") setDealValueStatus("idle");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveDealValue();
                    } else if (e.key === "Escape") {
                      setDealValueInput(String(currentDealValue));
                      setDealValueStatus("idle");
                      e.currentTarget.blur();
                    }
                  }}
                  title="Edita el monto y presiona Enter para guardar"
                  aria-label="Valor estimado"
                  className="w-20 bg-transparent text-right font-black text-emerald-700 text-xs focus:outline-none disabled:opacity-50"
                />
                {isSavingDealValue && (
                  <RefreshCw className="w-3 h-3 text-emerald-600 animate-spin shrink-0" />
                )}
                {dealValueStatus === "saved" && !isSavingDealValue && (
                  <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                )}
                {dealValueStatus === "error" && !isSavingDealValue && (
                  <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                )}
              </div>
            </div>
            <p className="text-[10px] text-slate-400 text-right">
              Presiona <span className="font-bold">Enter</span> para guardar
            </p>
          </CollapsibleSection>

          <CollapsibleSection
            title="Etiquetas WhatsApp"
            icon={<Tag className="w-3.5 h-3.5" />}
            sectionKey="tags"
            isOpen={openPanelSections.tags}
            onToggle={() => togglePanelSection("tags")}
          >
            <div className="flex flex-wrap gap-1.5 mb-2">
              {contact.tags.map((t) => (
                <span
                  key={t}
                  className="px-2.5 py-1 bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-bold rounded-lg flex items-center gap-1.5 shadow-2xs"
                >
                  <span className="flex items-center gap-1">
                    <Tag className="w-2.5 h-2.5" /> {t}
                  </span>
                  <button
                    onClick={() => handleRemoveTag(t)}
                    aria-label={`Eliminar etiqueta ${t}`}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer font-black"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <input
              type="text"
              placeholder="Agregar etiqueta + Enter..."
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleAddTag}
              className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-medium"
            />
          </CollapsibleSection>

          <CollapsibleSection
            title="Datos de Contacto"
            icon={<Phone className="w-3.5 h-3.5" />}
            sectionKey="details"
            isOpen={openPanelSections.details}
            onToggle={() => togglePanelSection("details")}
          >
            {isEditingDetails ? (
              <form onSubmit={handleSaveContactDetails} className="space-y-2.5">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3" /> Teléfono
                    </span>
                    <span className="font-mono text-[9px] text-slate-400">
                      {editPhone.length}/9 dígitos
                    </span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={9}
                    value={editPhone}
                    onChange={(e) => {
                      const onlyDigits = e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 9);
                      setEditPhone(onlyDigits);
                      if (detailsError) setDetailsError(null);
                    }}
                    placeholder="Ej. 987654321"
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 mb-1 flex items-center gap-1">
                    <Mail className="w-3 h-3" /> Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => {
                      setEditEmail(e.target.value);
                      if (detailsError) setDetailsError(null);
                    }}
                    placeholder="cliente@empresa.com"
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                {detailsError && (
                  <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{detailsError}</span>
                  </p>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={isSavingDetails}
                    onClick={() => {
                      setIsEditingDetails(false);
                      setDetailsError(null);
                    }}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingDetails}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                  >
                    {isSavingDetails ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <span>Guardar</span>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-slate-700 font-mono font-semibold text-xs">
                  <Phone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">
                    {currentPhone || "Sin teléfono"}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 font-medium text-xs">
                  <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">
                    {currentEmail || "Sin correo"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleOpenEditDetails}
                  className="mt-1 w-full py-1.5 px-2.5 bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Editar datos de contacto</span>
                </button>
              </div>
            )}
          </CollapsibleSection>

          <CollapsibleSection
            title="Bloc de Notas Privado (Extensión XIO)"
            icon={<FileText className="w-3.5 h-3.5" />}
            sectionKey="notes"
            isOpen={openPanelSections.notes}
            onToggle={() => togglePanelSection("notes")}
          >
            <textarea
              value={contact.notes}
              onChange={(e) => onUpdateContactNotes(contact.id, e.target.value)}
              rows={4}
              placeholder="Guarda recordatorios sobre este cliente..."
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 leading-relaxed font-medium shadow-inner"
            />
          </CollapsibleSection>
        </div>
      )}

      {isQuickRepliesModalOpen && (
        <QuickRepliesModal
          isOpen={isQuickRepliesModalOpen}
          onClose={() => setIsQuickRepliesModalOpen(false)}
          quickReplies={quickReplies}
          onSaveQuickReplies={(updated) => {
            if (onUpdateQuickReplies) {
              onUpdateQuickReplies(updated);
            }
          }}
        />
      )}

      {mediaPreview && (
        <div
          className="fixed inset-0 z-[100] flex flex-col bg-black/95 animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${mediaPreview.type === "video" ? "video" : "imagen"}`}
          onClick={() => setMediaPreview(null)}
        >
          <div className="flex h-14 shrink-0 items-center justify-between gap-4 px-4 text-white sm:px-6">
            <p className="truncate text-sm font-medium">{mediaPreview.alt}</p>
            <button
              type="button"
              onClick={() => setMediaPreview(null)}
              aria-label="Cerrar vista previa"
              className="rounded-full p-2 text-white/80 transition-colors hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8">
            {mediaPreview.type === "video" ? (
              <video
                src={mediaPreview.src}
                controls
                autoPlay
                playsInline
                aria-label={mediaPreview.alt}
                onClick={(event) => event.stopPropagation()}
                className="max-h-full max-w-full"
              />
            ) : (
              <img
                src={mediaPreview.src}
                alt={mediaPreview.alt}
                onClick={(event) => event.stopPropagation()}
                className="max-h-full max-w-full select-none object-contain"
              />
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmación para Eliminar Mensaje del Cliente */}
      {messageToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-extrabold text-sm text-slate-900">
                  ¿Eliminar mensaje del cliente?
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Esta acción borrará permanentemente el mensaje de la base de
                  datos de MongoDB y no se podrá deshacer.
                </p>
              </div>
            </div>

            {messageToDelete.text && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 italic line-clamp-3">
                "{messageToDelete.text}"
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMessageToDelete(null)}
                disabled={isDeletingMessage}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMessage}
                disabled={isDeletingMessage}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm shadow-rose-600/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {isDeletingMessage ? "Eliminando..." : "Sí, eliminar"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
