import { createFileRoute } from "@tanstack/react-router";
import { useState, useCallback, useEffect, useMemo } from "react";
import {
  BookOpen,
  Upload,
  Crown,
  Clock,
  CheckCircle2,
  XCircle,
  Lightbulb,
  History,
  Download,
  RefreshCw,
  Loader2,
  FileText,
  Sparkles,
  ChevronRight,
  Lock,
  Home,
  Settings,
  HelpCircle,
  BarChart3,
  Zap,
  Menu,
  X,
  ToggleLeft,
  ToggleRight,
  ClipboardList,
  Calculator,
  Users,
  Building2,
  PiggyBank,
  TrendingUp,
  FileSpreadsheet,
  AlertCircle,
  MessageSquare,
  Plus,
  Trash2,
  GripVertical,
  Mail,
  User,
  Eye,
  EyeOff,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useCreaoAuth } from "@/sdk/core/auth";
import { postMainOfficialApiPresignS3Upload } from "@/sdk/api-clients/CreaoFileUpload";
import { useOpenAIGPTVisionMutation } from "@/hooks/use-openai-gpt-vision";
import { useOpenAIGPTChatMutation } from "@/hooks/use-openai-gpt-chat";
import {
  UserSubscriptionORM,
  UserSubscriptionPlanType,
  UserSubscriptionSubscriptionStatus,
  type UserSubscriptionModel,
} from "@/components/data/orm/orm_user_subscription";
import {
  PracticeHistoryORM,
  PracticeHistoryExerciseType,
  type PracticeHistoryModel,
} from "@/components/data/orm/orm_practice_history";
import {
  UploadTrackingORM,
  UploadTrackingUserPlanType,
  type UploadTrackingModel,
} from "@/components/data/orm/orm_upload_tracking";

export const Route = createFileRoute("/")({
  component: LedgerLearnApp,
});

type ExerciseType = "journal_entry" | "t_account" | "financial_statement";

interface DraggableItem {
  id: string;
  content: string;
  type: "debit" | "credit" | "asset" | "liability" | "equity" | "revenue" | "expense";
}

interface DropZone {
  id: string;
  label: string;
  acceptedTypes: DraggableItem["type"][];
  items: DraggableItem[];
  correctItems: string[];
}

interface Exercise {
  id: string;
  type: ExerciseType;
  question: string;
  items: DraggableItem[];
  dropZones: DropZone[];
  explanation?: string;
}

interface PracticeSession {
  pdfUrl: string;
  exercise: Exercise;
  userAnswers: Record<string, string[]>;
  isCompleted: boolean;
  score: number;
}

type AccountType = "general_ledger" | "debtors_ledger" | "creditors_ledger" | "accounting_equation" | "trial_balance";

// T-Account structure for General Ledger
interface TAccount {
  id: string;
  name: string;
  accountType: "asset" | "liability" | "equity" | "revenue" | "expense";
  entries: TAccountEntry[];
}

interface TAccountEntry {
  id: string;
  date: string;
  details: string;
  debit: number | null;
  credit: number | null;
}

// User input entry for T-account (what user types in)
interface UserTAccountEntry {
  id: string;
  accountId: string;
  date: string;
  details: string;
  debit: string;
  credit: string;
}

// Step-by-step answer for a transaction
interface StepAnswer {
  transactionIndex: number;
  entries: {
    accountName: string;
    isDebit: boolean;
    amount: string;
  }[];
  isSubmitted: boolean;
  isCorrect?: boolean;
  feedback?: string;
}

// Parsed transaction from PDF - must have at least one debit and one credit
interface ParsedTransaction {
  id: string;
  date: string;
  description: string;
  entries: {
    accountName: string;
    debit: number | null;
    credit: number | null;
  }[];
}

// AI-detected test type result
interface DetectedTestType {
  testType: AccountType;
  confidence: number;
  relevantAccounts?: string[];
  transactions: ParsedTransaction[];
  scenario: string;
}

interface AccountEntry {
  id: string;
  date: string;
  description: string;
  debit: number | null;
  credit: number | null;
  balance: number | null;
}

interface PracticalTestSession {
  accountType: AccountType;
  scenario: string;
  transactions: Transaction[];
  parsedTransactions?: ParsedTransaction[];
  relevantAccounts?: string[];
  userTAccountEntries?: UserTAccountEntry[];
  userEntries: AccountEntry[];
  isCompleted: boolean;
  // Step-by-step mode
  currentStep: number;
  stepAnswers: StepAnswer[];
  totalSteps: number;
  // Currency symbol (default to $ when using built-in scenarios)
  currencySymbol: string;
}

interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "debit" | "credit";
}

interface AiMarkingResult {
  entryId: string;
  isCorrect: boolean;
  explanation: string;
  correctValue?: {
    debit: number | null;
    credit: number | null;
    balance: number | null;
  };
}

function LedgerLearnApp() {
  const { isAuthenticated, isLoading: authLoading } = useCreaoAuth();
  const [subscription, setSubscription] = useState<UserSubscriptionModel | null>(null);
  const [practiceHistory, setPracticeHistory] = useState<PracticeHistoryModel[]>([]);
  const [uploadTracking, setUploadTracking] = useState<UploadTrackingModel[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  const [currentSession, setCurrentSession] = useState<PracticeSession | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<string>("");
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [draggedItem, setDraggedItem] = useState<DraggableItem | null>(null);
  const [feedback, setFeedback] = useState<{ zoneId: string; correct: boolean } | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [explanation, setExplanation] = useState<string>("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeView, setActiveView] = useState<"home" | "practical" | "history" | "settings">("home");
  const [selectedPlan, setSelectedPlan] = useState<"monthly" | "yearly">("yearly");
  const [practicalTestSession, setPracticalTestSession] = useState<PracticalTestSession | null>(null);
  const [selectedAccountType, setSelectedAccountType] = useState<AccountType | null>(null);
  const [accountEntries, setAccountEntries] = useState<AccountEntry[]>([]);
  const [aiMarkingResults, setAiMarkingResults] = useState<AiMarkingResult[]>([]);
  const [isMarking, setIsMarking] = useState(false);
  const [practicalPdfUploading, setPracticalPdfUploading] = useState(false);
  const [practicalPdfProgress, setPracticalPdfProgress] = useState(0);
  const [detectedTestType, setDetectedTestType] = useState<DetectedTestType | null>(null);
  const [tAccounts, setTAccounts] = useState<TAccount[]>([]);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showRetryModal, setShowRetryModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingVariation, setIsGeneratingVariation] = useState(false);

  // Local auth state for login/signup
  const [localUser, setLocalUser] = useState<{
    id: string;
    email: string;
    displayName: string;
    isPremium: boolean;
    premiumExpiresAt: string | null;
  } | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authDisplayName, setAuthDisplayName] = useState("");
  const [authError, setAuthError] = useState("");
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const visionMutation = useOpenAIGPTVisionMutation();
  const chatMutation = useOpenAIGPTChatMutation();

  const isPremiumFromSubscription = useMemo(() => {
    return (
      subscription?.plan_type === UserSubscriptionPlanType.Premium &&
      subscription?.subscription_status === UserSubscriptionSubscriptionStatus.Active
    );
  }, [subscription]);

  // Combined premium status - either from subscription or local user
  const isPremium = isPremiumFromSubscription || (localUser?.isPremium ?? false);

  const canUploadToday = useMemo(() => {
    if (isPremium) return true;
    if (!subscription?.last_upload_timestamp) return true;
    const lastUpload = new Date(parseInt(subscription.last_upload_timestamp) * 1000);
    const now = new Date();
    const hoursSinceUpload = (now.getTime() - lastUpload.getTime()) / (1000 * 60 * 60);
    return hoursSinceUpload >= 24;
  }, [isPremium, subscription]);

  const timeUntilNextUpload = useMemo(() => {
    if (canUploadToday || isPremium) return null;
    if (!subscription?.last_upload_timestamp) return null;
    const lastUpload = new Date(parseInt(subscription.last_upload_timestamp) * 1000);
    const nextUpload = new Date(lastUpload.getTime() + 24 * 60 * 60 * 1000);
    const now = new Date();
    const diff = nextUpload.getTime() - now.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  }, [canUploadToday, isPremium, subscription]);

  // Check for existing local user session on mount
  useEffect(() => {
    const storedUser = localStorage.getItem("ledgerlearn_user");
    if (storedUser) {
      try {
        const user = JSON.parse(storedUser);
        setLocalUser(user);
      } catch {
        localStorage.removeItem("ledgerlearn_user");
      }
    }
  }, []);

  // Handle login
  const handleLogin = useCallback(async () => {
    if (!authEmail || !authPassword) {
      setAuthError("Please enter both email and password");
      return;
    }

    setIsAuthLoading(true);
    setAuthError("");

    try {
      // Check if user exists in localStorage users database
      const usersDb = localStorage.getItem("ledgerlearn_users_db");
      const users = usersDb ? JSON.parse(usersDb) : {};

      const user = users[authEmail.toLowerCase()];
      if (!user) {
        setAuthError("No account found with this email. Please sign up.");
        setIsAuthLoading(false);
        return;
      }

      // Simple password check (in production, use proper hashing)
      if (user.passwordHash !== btoa(authPassword)) {
        setAuthError("Incorrect password");
        setIsAuthLoading(false);
        return;
      }

      // Login successful
      const loggedInUser = {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        isPremium: user.isPremium || false,
        premiumExpiresAt: user.premiumExpiresAt || null,
      };

      // Update last login
      users[authEmail.toLowerCase()] = {
        ...user,
        lastLoginAt: Math.floor(Date.now() / 1000).toString(),
      };
      localStorage.setItem("ledgerlearn_users_db", JSON.stringify(users));

      // Store session
      localStorage.setItem("ledgerlearn_user", JSON.stringify(loggedInUser));
      setLocalUser(loggedInUser);

      // Clear form
      setAuthEmail("");
      setAuthPassword("");
    } catch (error) {
      console.error("Login error:", error);
      setAuthError("An error occurred. Please try again.");
    } finally {
      setIsAuthLoading(false);
    }
  }, [authEmail, authPassword]);

  // Handle signup
  const handleSignup = useCallback(async () => {
    if (!authEmail || !authPassword || !authDisplayName) {
      setAuthError("Please fill in all fields");
      return;
    }

    if (authPassword.length < 6) {
      setAuthError("Password must be at least 6 characters");
      return;
    }

    if (!authEmail.includes("@")) {
      setAuthError("Please enter a valid email address");
      return;
    }

    setIsAuthLoading(true);
    setAuthError("");

    try {
      // Check if user already exists
      const usersDb = localStorage.getItem("ledgerlearn_users_db");
      const users = usersDb ? JSON.parse(usersDb) : {};

      if (users[authEmail.toLowerCase()]) {
        setAuthError("An account with this email already exists. Please log in.");
        setIsAuthLoading(false);
        return;
      }

      // Create new user
      const newUserId = `user_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const newUser = {
        id: newUserId,
        email: authEmail.toLowerCase(),
        displayName: authDisplayName,
        passwordHash: btoa(authPassword), // Simple encoding (use bcrypt in production)
        createdAt: Math.floor(Date.now() / 1000).toString(),
        lastLoginAt: Math.floor(Date.now() / 1000).toString(),
        isPremium: false,
        premiumExpiresAt: null,
        uploads: [],
      };

      // Save to users database
      users[authEmail.toLowerCase()] = newUser;
      localStorage.setItem("ledgerlearn_users_db", JSON.stringify(users));

      // Create session
      const loggedInUser = {
        id: newUserId,
        email: authEmail.toLowerCase(),
        displayName: authDisplayName,
        isPremium: false,
        premiumExpiresAt: null,
      };

      localStorage.setItem("ledgerlearn_user", JSON.stringify(loggedInUser));
      setLocalUser(loggedInUser);

      // Clear form
      setAuthEmail("");
      setAuthPassword("");
      setAuthDisplayName("");
    } catch (error) {
      console.error("Signup error:", error);
      setAuthError("An error occurred. Please try again.");
    } finally {
      setIsAuthLoading(false);
    }
  }, [authEmail, authPassword, authDisplayName]);

  // Handle logout
  const handleLogout = useCallback(() => {
    localStorage.removeItem("ledgerlearn_user");
    setLocalUser(null);
    setSubscription(null);
    setPracticeHistory([]);
    setUploadTracking([]);
    setCurrentSession(null);
    setPracticalTestSession(null);
    setActiveView("home");
  }, []);

  // Update local user premium status
  const handleUpgradeToPremium = useCallback(() => {
    if (!localUser) return;

    const updatedUser = {
      ...localUser,
      isPremium: true,
      premiumExpiresAt: Math.floor(Date.now() / 1000 + 365 * 24 * 60 * 60).toString(), // 1 year
    };

    // Update session
    localStorage.setItem("ledgerlearn_user", JSON.stringify(updatedUser));
    setLocalUser(updatedUser);

    // Update users database
    const usersDb = localStorage.getItem("ledgerlearn_users_db");
    if (usersDb) {
      const users = JSON.parse(usersDb);
      if (users[localUser.email]) {
        users[localUser.email] = {
          ...users[localUser.email],
          isPremium: true,
          premiumExpiresAt: updatedUser.premiumExpiresAt,
        };
        localStorage.setItem("ledgerlearn_users_db", JSON.stringify(users));
      }
    }

    // Also update subscription if exists
    if (subscription) {
      const subscriptionORM = UserSubscriptionORM.getInstance();
      subscriptionORM.setUserSubscriptionById(subscription.id, {
        ...subscription,
        plan_type: UserSubscriptionPlanType.Premium,
      }).then((updated) => {
        if (updated.length > 0) {
          setSubscription(updated[0]);
        }
      });
    }

    setShowUpgradeModal(false);
  }, [localUser, subscription]);

  // Determine if user is effectively logged in (either via Creao auth or local auth)
  const isUserLoggedIn = isAuthenticated || !!localUser;

  useEffect(() => {
    const loadData = async () => {
      if (!isUserLoggedIn) {
        setIsLoadingData(false);
        return;
      }

      try {
        const subscriptionORM = UserSubscriptionORM.getInstance();
        const historyORM = PracticeHistoryORM.getInstance();
        const uploadORM = UploadTrackingORM.getInstance();

        const [subs, history, uploads] = await Promise.all([
          subscriptionORM.getAllUserSubscription(),
          historyORM.getAllPracticeHistory(),
          uploadORM.getAllUploadTracking(),
        ]);

        if (subs.length > 0) {
          setSubscription(subs[0]);
        } else {
          const newSub = await subscriptionORM.insertUserSubscription([
            {
              id: "",
              data_creator: "",
              data_updater: "",
              create_time: "",
              update_time: "",
              user_id: "",
              plan_type: UserSubscriptionPlanType.Core,
              subscription_status: UserSubscriptionSubscriptionStatus.Active,
              start_date: Math.floor(Date.now() / 1000).toString(),
              expiration_date: "",
              daily_upload_limit: 1,
              last_upload_timestamp: null,
            },
          ]);
          if (newSub.length > 0) {
            setSubscription(newSub[0]);
          }
        }

        setPracticeHistory(history);
        setUploadTracking(uploads);
      } catch (error) {
        console.error("Error loading data:", error);
      } finally {
        setIsLoadingData(false);
      }
    };

    loadData();
  }, [isAuthenticated]);

  const requirePremium = useCallback((feature: string): boolean => {
    if (isPremium) return false;
    setUpgradeFeature(feature);
    setShowUpgradeModal(true);
    return true;
  }, [isPremium]);

  const handleTogglePlan = useCallback(async () => {
    if (!subscription) return;

    const newPlanType = isPremium
      ? UserSubscriptionPlanType.Core
      : UserSubscriptionPlanType.Premium;

    try {
      const subscriptionORM = UserSubscriptionORM.getInstance();
      const updatedSub = await subscriptionORM.setUserSubscriptionById(subscription.id, {
        ...subscription,
        plan_type: newPlanType,
      });

      if (updatedSub) {
        setSubscription({
          ...subscription,
          plan_type: newPlanType,
        });
      }
    } catch (error) {
      console.error("Error toggling plan:", error);
    }
  }, [subscription, isPremium]);

  const handleFileUpload = useCallback(async (file: File) => {
    if (!canUploadToday) {
      if (requirePremium("Unlimited uploads")) return;
    }

    if (file.type !== "application/pdf") {
      alert("Please upload a PDF file");
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);

    try {
      const response = await postMainOfficialApiPresignS3Upload({
        body: {
          fileName: file.name,
          contentType: file.type,
        },
        headers: {
          "X-CREAO-API-NAME": "CreaoFileUpload",
          "X-CREAO-API-PATH": "/main/official-api/presign-s3-upload",
          "X-CREAO-API-ID": "68b68b97ac476c8df7efbeaf",
        },
      });

      if (response.error || !response.data) {
        throw new Error("Failed to get presigned URL");
      }

      setUploadProgress(30);

      const uploadResponse = await fetch(response.data.presignedUrl!, {
        method: "PUT",
        headers: {
          "Content-Type": file.type,
        },
        body: file,
      });

      if (!uploadResponse.ok) {
        throw new Error("Failed to upload file");
      }

      setUploadProgress(50);

      const pdfUrl = response.data.realFileUrl!;

      visionMutation.mutate(
        {
          imageUrl: pdfUrl,
          prompt: `Analyze this accounting document/problem. Extract the main accounting question or exercise. Identify whether this is:
1. A journal entry problem (recording transactions with debits and credits)
2. A T-account/ledger problem (posting to T-accounts)
3. A financial statement classification problem (categorizing items into correct statements)

Return a JSON response with:
{
  "type": "journal_entry" | "t_account" | "financial_statement",
  "question": "The extracted question text",
  "items": [
    { "id": "unique_id", "content": "item description", "type": "debit|credit|asset|liability|equity|revenue|expense" }
  ],
  "dropZones": [
    { "id": "zone_id", "label": "Zone name", "acceptedTypes": ["type1", "type2"], "correctItems": ["item_id1", "item_id2"] }
  ]
}`,
        },
        {
          onSuccess: async (data) => {
            setUploadProgress(80);

            try {
              const parsed = JSON.parse(data.content);
              const exercise: Exercise = {
                id: Date.now().toString(),
                type: parsed.type as ExerciseType,
                question: parsed.question,
                items: parsed.items || generateDefaultItems(parsed.type),
                dropZones: parsed.dropZones || generateDefaultDropZones(parsed.type),
              };

              setCurrentSession({
                pdfUrl,
                exercise,
                userAnswers: {},
                isCompleted: false,
                score: 0,
              });

              if (subscription) {
                const subscriptionORM = UserSubscriptionORM.getInstance();
                const uploadORM = UploadTrackingORM.getInstance();

                await subscriptionORM.setUserSubscriptionById(subscription.id, {
                  ...subscription,
                  last_upload_timestamp: Math.floor(Date.now() / 1000).toString(),
                });

                await uploadORM.insertUploadTracking([
                  {
                    id: "",
                    data_creator: "",
                    data_updater: "",
                    create_time: "",
                    update_time: "",
                    user_id: subscription.user_id,
                    upload_timestamp: Math.floor(Date.now() / 1000).toString(),
                    user_plan_type: isPremium
                      ? UploadTrackingUserPlanType.Premium
                      : UploadTrackingUserPlanType.Core,
                  },
                ]);

                setSubscription({
                  ...subscription,
                  last_upload_timestamp: Math.floor(Date.now() / 1000).toString(),
                });
              }
            } catch {
              const fallbackExercise = createFallbackExercise();
              setCurrentSession({
                pdfUrl,
                exercise: fallbackExercise,
                userAnswers: {},
                isCompleted: false,
                score: 0,
              });
            }

            setUploadProgress(100);
            setTimeout(() => {
              setIsUploading(false);
              setUploadProgress(0);
            }, 500);
          },
          onError: () => {
            const fallbackExercise = createFallbackExercise();
            setCurrentSession({
              pdfUrl,
              exercise: fallbackExercise,
              userAnswers: {},
              isCompleted: false,
              score: 0,
            });
            setIsUploading(false);
            setUploadProgress(0);
          },
        }
      );
    } catch (error) {
      console.error("Upload error:", error);
      setIsUploading(false);
      setUploadProgress(0);
    }
  }, [canUploadToday, requirePremium, visionMutation, subscription, isPremium]);

  const handleDragStart = useCallback((item: DraggableItem) => {
    setDraggedItem(item);
  }, []);

  const handleDragEnd = useCallback(() => {
    setDraggedItem(null);
  }, []);

  const handleDrop = useCallback(
    (zoneId: string) => {
      if (!draggedItem || !currentSession) return;

      const zone = currentSession.exercise.dropZones.find((z) => z.id === zoneId);
      if (!zone) return;

      if (!zone.acceptedTypes.includes(draggedItem.type)) {
        setFeedback({ zoneId, correct: false });
        setTimeout(() => setFeedback(null), 1000);
        return;
      }

      const isCorrect = zone.correctItems.includes(draggedItem.id);
      setFeedback({ zoneId, correct: isCorrect });
      setTimeout(() => setFeedback(null), 1000);

      const updatedZones = currentSession.exercise.dropZones.map((z) => {
        if (z.id === zoneId) {
          const alreadyHas = z.items.some((i) => i.id === draggedItem.id);
          if (!alreadyHas) {
            return { ...z, items: [...z.items, draggedItem] };
          }
        }
        return z;
      });

      const remainingItems = currentSession.exercise.items.filter(
        (i) => i.id !== draggedItem.id
      );

      const newUserAnswers = {
        ...currentSession.userAnswers,
        [zoneId]: [...(currentSession.userAnswers[zoneId] || []), draggedItem.id],
      };

      const allItemsPlaced = remainingItems.length === 0;
      let score = 0;
      if (allItemsPlaced) {
        let correctCount = 0;
        let totalCount = 0;
        for (const z of updatedZones) {
          for (const item of z.items) {
            totalCount++;
            if (z.correctItems.includes(item.id)) {
              correctCount++;
            }
          }
        }
        score = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
      }

      setCurrentSession({
        ...currentSession,
        exercise: {
          ...currentSession.exercise,
          items: remainingItems,
          dropZones: updatedZones,
        },
        userAnswers: newUserAnswers,
        isCompleted: allItemsPlaced,
        score,
      });

      setDraggedItem(null);
    },
    [draggedItem, currentSession]
  );

  const handleGetHint = useCallback(() => {
    if (!currentSession || currentSession.exercise.items.length === 0) return;

    const nextItem = currentSession.exercise.items[0];
    const correctZone = currentSession.exercise.dropZones.find((z) =>
      z.correctItems.includes(nextItem.id)
    );

    if (correctZone) {
      alert(`Hint: Consider the "${correctZone.label}" category for this item.`);
    }
  }, [currentSession]);

  const handleGetExplanation = useCallback(async () => {
    if (!currentSession) return;

    if (requirePremium("Detailed explanations")) return;

    setShowExplanation(true);

    chatMutation.mutate(
      {
        messages: [
          {
            role: "system",
            content:
              "You are an expert accounting tutor. Provide clear, step-by-step explanations for accounting problems.",
          },
          {
            role: "user",
            content: `Explain the accounting concepts behind this exercise:

Question: ${currentSession.exercise.question}

Exercise Type: ${currentSession.exercise.type}

Provide a detailed explanation covering:
1. The relevant accounting principles
2. Why each item belongs in its correct category
3. Common mistakes students make
4. Tips for remembering the correct placements`,
          },
        ],
      },
      {
        onSuccess: (data) => {
          setExplanation(data.content);
        },
        onError: () => {
          setExplanation("Unable to generate explanation. Please try again later.");
        },
      }
    );
  }, [currentSession, requirePremium, chatMutation]);

  const handleSaveProgress = useCallback(async () => {
    if (!currentSession || !subscription) return;

    if (requirePremium("Save practice history")) return;

    try {
      const historyORM = PracticeHistoryORM.getInstance();
      const exerciseTypeMap: Record<ExerciseType, PracticeHistoryExerciseType> = {
        journal_entry: PracticeHistoryExerciseType.JournalEntry,
        t_account: PracticeHistoryExerciseType.TAccount,
        financial_statement: PracticeHistoryExerciseType.FinancialStatement,
      };

      await historyORM.insertPracticeHistory([
        {
          id: "",
          data_creator: "",
          data_updater: "",
          create_time: "",
          update_time: "",
          user_id: subscription.user_id,
          exercise_type: exerciseTypeMap[currentSession.exercise.type],
          pdf_file_url: currentSession.pdfUrl,
          user_answers: JSON.stringify(currentSession.userAnswers),
          is_correct: currentSession.score >= 70,
          completed_at: Math.floor(Date.now() / 1000).toString(),
        },
      ]);

      alert("Progress saved successfully!");
    } catch (error) {
      console.error("Error saving progress:", error);
    }
  }, [currentSession, subscription, requirePremium]);

  const handleExport = useCallback(() => {
    if (requirePremium("Export practice tests")) return;
    setShowExportModal(true);
  }, [requirePremium]);

  const handleRetry = useCallback(() => {
    if (requirePremium("Problem variations")) return;
    setShowRetryModal(true);
  }, [requirePremium]);

  const exportToPDF = useCallback(async (format: "pdf" | "txt" | "json") => {
    if (!practicalTestSession && !currentSession) {
      alert("No test session to export. Please start a test first.");
      return;
    }

    setIsExporting(true);

    try {
      let content = "";
      let filename = "";

      if (practicalTestSession) {
        const accountTypeLabels: Record<AccountType, string> = {
          general_ledger: "General Ledger",
          debtors_ledger: "Debtors Ledger",
          creditors_ledger: "Creditors Ledger",
          accounting_equation: "Accounting Equation",
          trial_balance: "Trial Balance",
        };

        if (format === "json") {
          content = JSON.stringify({
            testType: practicalTestSession.accountType,
            testName: accountTypeLabels[practicalTestSession.accountType],
            scenario: practicalTestSession.scenario,
            transactions: practicalTestSession.transactions,
            userEntries: accountEntries,
            aiMarkingResults: aiMarkingResults,
            completedAt: new Date().toISOString(),
            score: aiMarkingResults.length > 0
              ? Math.round((aiMarkingResults.filter(r => r.isCorrect).length / aiMarkingResults.length) * 100)
              : null,
          }, null, 2);
          filename = `ledgerlearn-${practicalTestSession.accountType}-${Date.now()}.json`;
        } else {
          content = `LEDGERLEARN PRACTICE TEST EXPORT\n${"=".repeat(40)}\n\n`;
          content += `Test Type: ${accountTypeLabels[practicalTestSession.accountType]}\n`;
          content += `Date: ${new Date().toLocaleDateString()}\n\n`;
          content += `SCENARIO\n${"-".repeat(40)}\n${practicalTestSession.scenario}\n\n`;
          content += `TRANSACTIONS\n${"-".repeat(40)}\n`;
          practicalTestSession.transactions.forEach((t, i) => {
            content += `${i + 1}. ${t.date} - ${t.description}\n`;
            content += `   Amount: R${t.amount.toLocaleString()} (${t.type})\n\n`;
          });

          if (accountEntries.length > 0) {
            content += `\nYOUR ENTRIES\n${"-".repeat(40)}\n`;
            accountEntries.forEach((e, i) => {
              content += `${i + 1}. ${e.date} - ${e.description}\n`;
              content += `   Debit: ${e.debit ? `R${e.debit.toLocaleString()}` : "-"}\n`;
              content += `   Credit: ${e.credit ? `R${e.credit.toLocaleString()}` : "-"}\n`;
              content += `   Balance: ${e.balance !== null ? `R${e.balance.toLocaleString()}` : "-"}\n\n`;
            });
          }

          if (aiMarkingResults.length > 0) {
            content += `\nAI FEEDBACK\n${"-".repeat(40)}\n`;
            aiMarkingResults.forEach((r, i) => {
              content += `Entry ${i + 1}: ${r.isCorrect ? "CORRECT" : "INCORRECT"}\n`;
              content += `${r.explanation}\n\n`;
            });

            const score = Math.round((aiMarkingResults.filter(r => r.isCorrect).length / aiMarkingResults.length) * 100);
            content += `\nFINAL SCORE: ${score}%\n`;
          }

          filename = `ledgerlearn-${practicalTestSession.accountType}-${Date.now()}.txt`;
        }
      } else if (currentSession) {
        if (format === "json") {
          content = JSON.stringify({
            exerciseType: currentSession.exercise.type,
            question: currentSession.exercise.question,
            userAnswers: currentSession.userAnswers,
            score: currentSession.score,
            isCompleted: currentSession.isCompleted,
            completedAt: new Date().toISOString(),
          }, null, 2);
          filename = `ledgerlearn-theory-${currentSession.exercise.type}-${Date.now()}.json`;
        } else {
          content = `LEDGERLEARN THEORY TEST EXPORT\n${"=".repeat(40)}\n\n`;
          content += `Exercise Type: ${currentSession.exercise.type.replace(/_/g, " ")}\n`;
          content += `Date: ${new Date().toLocaleDateString()}\n\n`;
          content += `QUESTION\n${"-".repeat(40)}\n${currentSession.exercise.question}\n\n`;

          if (currentSession.isCompleted) {
            content += `\nRESULT\n${"-".repeat(40)}\n`;
            content += `Score: ${currentSession.score}%\n`;
          }

          filename = `ledgerlearn-theory-${currentSession.exercise.type}-${Date.now()}.txt`;
        }
      }

      // Create and download file
      const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setShowExportModal(false);
    } catch (error) {
      console.error("Export error:", error);
      alert("Failed to export. Please try again.");
    } finally {
      setIsExporting(false);
    }
  }, [practicalTestSession, currentSession, accountEntries, aiMarkingResults]);

  const generateVariation = useCallback(async () => {
    if (!practicalTestSession) {
      alert("No practical test session active. Please start a practical test first.");
      return;
    }

    setIsGeneratingVariation(true);

    const prompt = `Generate a new variation of this accounting exercise. Keep the same account type and difficulty level, but change the specific transactions.

Current Exercise:
Account Type: ${practicalTestSession.accountType}
Scenario: ${practicalTestSession.scenario}
Number of Transactions: ${practicalTestSession.transactions.length}

Generate a new set of transactions with:
1. Same account type (${practicalTestSession.accountType})
2. Similar number of transactions (${practicalTestSession.transactions.length})
3. Different amounts and descriptions
4. Realistic accounting scenarios

Return a JSON object with this structure:
{
  "scenario": "New scenario description",
  "transactions": [
    { "id": "t1", "date": "YYYY-MM-DD", "description": "Transaction description", "amount": number, "type": "debit" | "credit" }
  ]
}`;

    chatMutation.mutate(
      {
        messages: [
          { role: "system", content: "You are an expert accounting teacher creating practice exercises. Generate realistic, educational accounting problems." },
          { role: "user", content: prompt },
        ],
      },
      {
        onSuccess: (data) => {
          try {
            const jsonMatch = data.content.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]) as { scenario: string; transactions: Transaction[] };

              // Reset and start new session with variation
              setPracticalTestSession({
                accountType: practicalTestSession.accountType,
                scenario: parsed.scenario,
                transactions: parsed.transactions,
                userEntries: [],
                isCompleted: false,
                currentStep: 0,
                stepAnswers: [],
                totalSteps: parsed.transactions.length,
                currencySymbol: practicalTestSession.currencySymbol,
              });
              setAccountEntries([]);
              setAiMarkingResults([]);
              setShowRetryModal(false);
            }
          } catch (e) {
            console.error("Failed to parse variation:", e);
            alert("Failed to generate variation. Please try again.");
          }
          setIsGeneratingVariation(false);
        },
        onError: () => {
          alert("Failed to generate variation. Please try again.");
          setIsGeneratingVariation(false);
        },
      }
    );
  }, [practicalTestSession, chatMutation]);

  const handleViewHistory = useCallback(() => {
    if (requirePremium("View practice history")) return;
    setShowHistoryModal(true);
  }, [requirePremium]);

  // Handle document upload for practical test with AI detection
  const handlePracticalPdfUpload = useCallback(async (file: File) => {
    if (!canUploadToday) {
      if (requirePremium("Unlimited uploads")) return;
    }

    // Accept both images and PDFs
    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf";

    if (!isImage && !isPdf) {
      alert("Please upload an image (PNG, JPG) or PDF file");
      return;
    }

    setPracticalPdfUploading(true);
    setPracticalPdfProgress(10);

    try {
      let imageDataUrl: string | null = null;

      // For PDFs, we'll convert to data URL and use chat API instead
      // For images, we can use the Vision API directly
      if (isImage) {
        // Convert image to data URL for better compatibility
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      }

      setPracticalPdfProgress(30);

      // Upload to S3 for reference
      const response = await postMainOfficialApiPresignS3Upload({
        body: {
          fileName: file.name,
          contentType: file.type,
        },
        headers: {
          "X-CREAO-API-NAME": "CreaoFileUpload",
          "X-CREAO-API-PATH": "/main/official-api/presign-s3-upload",
          "X-CREAO-API-ID": "68b68b97ac476c8df7efbeaf",
        },
      });

      if (response.error || !response.data) {
        throw new Error("Failed to get presigned URL");
      }

      const uploadResponse = await fetch(response.data.presignedUrl!, {
        method: "PUT",
        headers: {
          "Content-Type": file.type,
        },
        body: file,
      });

      if (!uploadResponse.ok) {
        throw new Error("Failed to upload file");
      }

      setPracticalPdfProgress(50);

      const fileUrl = response.data.realFileUrl!;

      // For images, use Vision API with the data URL for better compatibility
      // For PDFs, show an error message as they need image conversion
      if (isPdf) {
        alert("PDF files cannot be directly analyzed. Please take a screenshot or photo of your accounting document and upload it as an image (PNG, JPG).");
        setPracticalPdfUploading(false);
        setPracticalPdfProgress(0);
        return;
      }

      // Use AI Vision to analyze the image and detect test type
      visionMutation.mutate(
        {
          imageUrl: imageDataUrl!,
          prompt: `Analyze this accounting document carefully. You need to:

1. DETECT THE TEST TYPE - Determine what type of accounting test/ledger this is:
   - "general_ledger" - If it shows multiple T-accounts, chart of accounts, or general ledger entries
   - "debtors_ledger" - If it focuses on customer accounts, accounts receivable, or debtor balances
   - "creditors_ledger" - If it focuses on supplier accounts, accounts payable, or creditor balances
   - "accounting_equation" - If it shows cash receipts and payments journal
   - "trial_balance" - If it shows a trial balance with debit and credit columns

2. EXTRACT TRANSACTIONS - Each accounting transaction MUST have at least one debit entry AND one credit entry (double-entry bookkeeping). Extract all transactions with their proper entries.

3. FOR GENERAL LEDGER - Identify which specific T-accounts are relevant/needed for this test.

Return a JSON response with this EXACT structure:
{
  "testType": "general_ledger" | "debtors_ledger" | "creditors_ledger" | "accounting_equation" | "trial_balance",
  "confidence": 0.0 to 1.0,
  "scenario": "Brief description of the exercise scenario",
  "relevantAccounts": ["Account Name 1", "Account Name 2"], // For general_ledger, list the T-accounts that should be shown
  "transactions": [
    {
      "id": "t1",
      "date": "YYYY-MM-DD",
      "description": "Transaction description",
      "entries": [
        { "accountName": "Cash", "debit": 5000, "credit": null },
        { "accountName": "Capital", "debit": null, "credit": 5000 }
      ]
    }
  ]
}

IMPORTANT:
- Every transaction MUST have entries that balance (total debits = total credits)
- Each transaction must have at least 2 entries (one debit, one credit minimum)
- If the document doesn't clearly show a specific test type, default to "general_ledger"
- Extract actual amounts from the document`,
        },
        {
          onSuccess: async (data) => {
            setPracticalPdfProgress(80);

            try {
              // Try to parse the JSON response
              const jsonMatch = data.content.match(/\{[\s\S]*\}/);
              if (!jsonMatch) {
                throw new Error("No valid JSON in response");
              }

              const parsed = JSON.parse(jsonMatch[0]) as DetectedTestType;

              // Validate that transactions have proper debit/credit entries
              const validatedTransactions = parsed.transactions.map((t) => {
                // Ensure each transaction has at least one debit and one credit
                const hasDebit = t.entries.some((e) => e.debit !== null && e.debit > 0);
                const hasCredit = t.entries.some((e) => e.credit !== null && e.credit > 0);

                if (!hasDebit || !hasCredit) {
                  // If missing, try to balance it
                  const totalDebit = t.entries.reduce((sum, e) => sum + (e.debit || 0), 0);
                  const totalCredit = t.entries.reduce((sum, e) => sum + (e.credit || 0), 0);

                  if (totalDebit > totalCredit) {
                    t.entries.push({
                      accountName: "Suspense",
                      debit: null,
                      credit: totalDebit - totalCredit,
                    });
                  } else if (totalCredit > totalDebit) {
                    t.entries.push({
                      accountName: "Suspense",
                      debit: totalCredit - totalDebit,
                      credit: null,
                    });
                  }
                }

                return t;
              });

              const detectedTest: DetectedTestType = {
                ...parsed,
                transactions: validatedTransactions,
              };

              setDetectedTestType(detectedTest);

              // If it's a general ledger, create T-accounts for relevant accounts
              if (detectedTest.testType === "general_ledger" && detectedTest.relevantAccounts) {
                const accounts: TAccount[] = detectedTest.relevantAccounts.map((name, idx) => ({
                  id: `taccount-${idx}`,
                  name,
                  accountType: inferAccountType(name),
                  entries: [],
                }));
                setTAccounts(accounts);
              }

              // Convert to transactions format for the practical test
              // Each parsed transaction becomes ONE transaction (with both debit and credit inside)
              const transactions: Transaction[] = validatedTransactions.map((t, idx) => {
                // Get the total amount from the transaction entries
                const totalDebit = t.entries.reduce((sum, e) => sum + (e.debit || 0), 0);
                return {
                  id: `t${idx}`,
                  date: t.date,
                  description: t.description,
                  amount: totalDebit,
                  type: "debit" as const, // This is just a marker, user will specify both sides
                };
              });

              setPracticalTestSession({
                accountType: detectedTest.testType,
                scenario: detectedTest.scenario || `AI-detected ${detectedTest.testType.replace(/_/g, " ")} exercise`,
                transactions,
                parsedTransactions: validatedTransactions,
                relevantAccounts: detectedTest.relevantAccounts,
                userEntries: [],
                isCompleted: false,
                currentStep: 0,
                stepAnswers: [],
                totalSteps: transactions.length,
                currencySymbol: "R", // Use Rand for uploaded files (South African context)
              });

              // Update upload tracking
              if (subscription) {
                const subscriptionORM = UserSubscriptionORM.getInstance();
                const uploadORM = UploadTrackingORM.getInstance();

                await subscriptionORM.setUserSubscriptionById(subscription.id, {
                  ...subscription,
                  last_upload_timestamp: Math.floor(Date.now() / 1000).toString(),
                });

                await uploadORM.insertUploadTracking([
                  {
                    id: "",
                    data_creator: "",
                    data_updater: "",
                    create_time: "",
                    update_time: "",
                    user_id: subscription.user_id,
                    upload_timestamp: Math.floor(Date.now() / 1000).toString(),
                    user_plan_type: isPremium
                      ? UploadTrackingUserPlanType.Premium
                      : UploadTrackingUserPlanType.Core,
                  },
                ]);

                setSubscription({
                  ...subscription,
                  last_upload_timestamp: Math.floor(Date.now() / 1000).toString(),
                });
              }

            } catch (parseError) {
              console.error("Error parsing AI response:", parseError);
              // Fall back to a default general ledger test
              alert("Could not parse the PDF. Please try a clearer document or select a test type manually.");
            }

            setPracticalPdfProgress(100);
            setTimeout(() => {
              setPracticalPdfUploading(false);
              setPracticalPdfProgress(0);
            }, 500);
          },
          onError: (error) => {
            console.error("Vision analysis error:", error);
            alert("Failed to analyze the PDF. Please try again.");
            setPracticalPdfUploading(false);
            setPracticalPdfProgress(0);
          },
        }
      );
    } catch (error) {
      console.error("Upload error:", error);
      setPracticalPdfUploading(false);
      setPracticalPdfProgress(0);
    }
  }, [canUploadToday, requirePremium, visionMutation, subscription, isPremium]);

  // Helper function to infer account type from name
  const inferAccountType = (accountName: string): TAccount["accountType"] => {
    const name = accountName.toLowerCase();

    // Assets
    if (name.includes("cash") || name.includes("bank") || name.includes("receivable") ||
        name.includes("equipment") || name.includes("vehicle") || name.includes("inventory") ||
        name.includes("stock") || name.includes("debtor") || name.includes("prepaid")) {
      return "asset";
    }

    // Liabilities
    if (name.includes("payable") || name.includes("creditor") || name.includes("loan") ||
        name.includes("accrued") || name.includes("unearned") || name.includes("mortgage")) {
      return "liability";
    }

    // Equity
    if (name.includes("capital") || name.includes("owner") || name.includes("retained") ||
        name.includes("drawings") || name.includes("share") || name.includes("equity")) {
      return "equity";
    }

    // Revenue
    if (name.includes("revenue") || name.includes("income") || name.includes("sales") ||
        name.includes("service") || name.includes("fee") || name.includes("interest earned")) {
      return "revenue";
    }

    // Expenses
    if (name.includes("expense") || name.includes("cost") || name.includes("rent") ||
        name.includes("salary") || name.includes("wage") || name.includes("utility") ||
        name.includes("insurance") || name.includes("depreciation") || name.includes("supplies")) {
      return "expense";
    }

    return "asset"; // Default
  };

  const handleStartPracticalTest = useCallback((accountType: AccountType) => {
    const scenarios: Record<AccountType, { scenario: string; transactions: Transaction[]; relevantAccounts: string[] }> = {
      general_ledger: {
        scenario: "Record the following transactions in the General Ledger for ABC Company for the month of January 2024.",
        transactions: [
          { id: "t1", date: "2024-01-05", description: "Received cash from owner as capital contribution", amount: 50000, type: "debit" },
          { id: "t2", date: "2024-01-08", description: "Purchased equipment on credit from supplier", amount: 15000, type: "debit" },
          { id: "t3", date: "2024-01-12", description: "Paid rent for the month by cash", amount: 3000, type: "debit" },
          { id: "t4", date: "2024-01-18", description: "Received cash from customer for services rendered", amount: 8000, type: "debit" },
          { id: "t5", date: "2024-01-25", description: "Paid salaries to employees by cash", amount: 5000, type: "debit" },
        ],
        relevantAccounts: ["Cash", "Capital", "Equipment", "Accounts Payable", "Rent Expense", "Service Revenue", "Salaries Expense", "Debtors Control", "Creditors Control"],
      },
      debtors_ledger: {
        scenario: "Manage the Debtors Ledger for Customer: John Smith. Opening balance: R2,500.",
        transactions: [
          { id: "t1", date: "2024-01-03", description: "Invoice #1001 - Goods sold on credit", amount: 4500, type: "debit" },
          { id: "t2", date: "2024-01-10", description: "Receipt - Partial payment received", amount: 3000, type: "credit" },
          { id: "t3", date: "2024-01-15", description: "Invoice #1015 - Additional services", amount: 2000, type: "debit" },
          { id: "t4", date: "2024-01-22", description: "Credit note #CN01 - Returns", amount: 500, type: "credit" },
          { id: "t5", date: "2024-01-28", description: "Receipt - Payment received", amount: 2500, type: "credit" },
        ],
        relevantAccounts: ["John Smith (Debtor)"],
      },
      creditors_ledger: {
        scenario: "Manage the Creditors Ledger for Supplier: XYZ Supplies Ltd. Opening balance: R5,000 (owing).",
        transactions: [
          { id: "t1", date: "2024-01-02", description: "Invoice received - Stock purchased", amount: 8000, type: "credit" },
          { id: "t2", date: "2024-01-09", description: "Payment made - Cheque #201", amount: 5000, type: "debit" },
          { id: "t3", date: "2024-01-14", description: "Invoice received - Office supplies", amount: 1500, type: "credit" },
          { id: "t4", date: "2024-01-20", description: "Debit note - Defective goods returned", amount: 800, type: "debit" },
          { id: "t5", date: "2024-01-30", description: "Payment made - EFT", amount: 4000, type: "debit" },
        ],
        relevantAccounts: ["XYZ Supplies Ltd (Creditor)"],
      },
      accounting_equation: {
        scenario: "For each transaction below, identify which accounts are debited and credited, and explain the effect on the Accounting Equation (Assets = Liabilities + Owner's Equity).",
        transactions: [
          { id: "t1", date: "2024-01-05", description: "Owner invested cash of $50,000 into the business", amount: 50000, type: "debit" },
          { id: "t2", date: "2024-01-08", description: "Purchased equipment for $15,000 on credit", amount: 15000, type: "debit" },
          { id: "t3", date: "2024-01-12", description: "Paid rent expense of $3,000 by cash", amount: 3000, type: "credit" },
          { id: "t4", date: "2024-01-18", description: "Received $8,000 cash from customers for services", amount: 8000, type: "debit" },
          { id: "t5", date: "2024-01-25", description: "Paid $5,000 to creditors", amount: 5000, type: "credit" },
        ],
        relevantAccounts: ["Cash", "Capital", "Equipment", "Accounts Payable", "Rent Expense", "Service Revenue"],
      },
      trial_balance: {
        scenario: "Review the Pre-Adjusted Trial Balance below. You need to process the list of adjustments provided. For each adjustment, record the journal entry (debit and credit accounts with amounts).",
        transactions: [
          // These represent the pre-adjusted trial balance values
          { id: "t1", date: "2024-01-31", description: "Capital", amount: 50000, type: "credit" },
          { id: "t2", date: "2024-01-31", description: "Equipment", amount: 25000, type: "debit" },
          { id: "t3", date: "2024-01-31", description: "Bank", amount: 15000, type: "debit" },
          { id: "t4", date: "2024-01-31", description: "Debtors Control", amount: 8000, type: "debit" },
          { id: "t5", date: "2024-01-31", description: "Creditors Control", amount: 6000, type: "credit" },
          { id: "t6", date: "2024-01-31", description: "Sales", amount: 35000, type: "credit" },
          { id: "t7", date: "2024-01-31", description: "Purchases", amount: 22000, type: "debit" },
          { id: "t8", date: "2024-01-31", description: "Rent Expense", amount: 4000, type: "debit" },
          { id: "t9", date: "2024-01-31", description: "Salaries", amount: 12000, type: "debit" },
          { id: "t10", date: "2024-01-31", description: "Loan", amount: 10000, type: "credit" },
          { id: "t11", date: "2024-01-31", description: "Prepaid Insurance", amount: 2400, type: "debit" },
          { id: "t12", date: "2024-01-31", description: "Accumulated Depreciation", amount: 0, type: "credit" },
        ],
        relevantAccounts: ["Capital", "Equipment", "Bank", "Debtors Control", "Creditors Control", "Sales", "Purchases", "Rent Expense", "Salaries", "Loan", "Prepaid Insurance", "Insurance Expense", "Depreciation Expense", "Accumulated Depreciation", "Accrued Expenses", "Interest Expense"],
      },
    };

    const data = scenarios[accountType];

    // Create T-accounts for the relevant accounts
    const newTAccounts: TAccount[] = data.relevantAccounts.map((name, idx) => ({
      id: `taccount-${idx}`,
      name,
      accountType: inferAccountType(name),
      entries: [],
    }));
    setTAccounts(newTAccounts);

    setPracticalTestSession({
      accountType,
      scenario: data.scenario,
      transactions: data.transactions,
      relevantAccounts: data.relevantAccounts,
      userTAccountEntries: [],
      userEntries: [],
      isCompleted: false,
      currentStep: 0,
      stepAnswers: [],
      totalSteps: data.transactions.length,
      currencySymbol: "$", // Use USD for default/built-in scenarios
    });
    setAccountEntries([]);
    setAiMarkingResults([]);
    setSelectedAccountType(accountType);
  }, []);

  const handleSubmitForMarking = useCallback(async () => {
    if (!practicalTestSession || accountEntries.length === 0) return;

    setIsMarking(true);

    // Group entries by account for better marking context
    const entriesByAccount: Record<string, typeof accountEntries> = {};
    for (const entry of accountEntries) {
      const accountName = entry.description.split(":")[0] || "Unknown";
      if (!entriesByAccount[accountName]) {
        entriesByAccount[accountName] = [];
      }
      entriesByAccount[accountName].push(entry);
    }

    const prompt = `You are an expert accounting teacher marking a student's practical accounting exercise using T-accounts.

Exercise Type: ${practicalTestSession.accountType.replace(/_/g, " ").toUpperCase()}
Scenario: ${practicalTestSession.scenario}

Transactions that needed to be recorded:
${practicalTestSession.transactions.map((t) => `- ${t.date}: ${t.description} - Amount: R${t.amount} (${t.type})`).join("\n")}

Relevant T-Accounts that should be used: ${practicalTestSession.relevantAccounts?.join(", ") || "Various accounts"}

Student's T-Account entries (grouped by account):
${Object.entries(entriesByAccount).map(([accountName, entries]) => `
${accountName}:
${entries.map((e, i) => `  ${i + 1}. Date: ${e.date || "Not specified"}, Details: ${e.description.split(":")[1]?.trim() || "Not specified"}, Debit: ${e.debit ? `R${e.debit}` : "—"}, Credit: ${e.credit ? `R${e.credit}` : "—"}`).join("\n")}`).join("\n")}

Please analyze the student's entries and check:
1. Are the correct accounts being used for each transaction?
2. Are debits and credits on the correct side for each account type?
3. Are the amounts correct?
4. Does double-entry bookkeeping balance (total debits = total credits)?

Return a JSON array with feedback for each entry:
[
  {
    "entryId": "entry_index_0",
    "isCorrect": true/false,
    "explanation": "Detailed explanation including the accounting principle and what the student did right or wrong",
    "correctValue": { "debit": number|null, "credit": number|null, "balance": number|null }
  }
]

Be educational and explain WHY each entry is correct or incorrect based on accounting principles.`;

    chatMutation.mutate(
      {
        messages: [
          { role: "system", content: "You are an expert accounting tutor. Provide detailed, educational feedback on accounting exercises. Always return valid JSON." },
          { role: "user", content: prompt },
        ],
      },
      {
        onSuccess: (data) => {
          try {
            const jsonMatch = data.content.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
              const results = JSON.parse(jsonMatch[0]) as AiMarkingResult[];
              setAiMarkingResults(results);
            }
          } catch {
            setAiMarkingResults([
              {
                entryId: "error",
                isCorrect: false,
                explanation: "Unable to parse AI response. Please try again.",
              },
            ]);
          }
          setIsMarking(false);
          setPracticalTestSession((prev) => prev ? { ...prev, isCompleted: true } : null);
        },
        onError: () => {
          setAiMarkingResults([
            {
              entryId: "error",
              isCorrect: false,
              explanation: "Failed to get AI feedback. Please try again.",
            },
          ]);
          setIsMarking(false);
        },
      }
    );
  }, [practicalTestSession, accountEntries, chatMutation]);

  const handleResetPracticalTest = useCallback(() => {
    setPracticalTestSession(null);
    setAccountEntries([]);
    setAiMarkingResults([]);
    setSelectedAccountType(null);
  }, []);

  if (authLoading || isLoadingData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-violet-50 via-indigo-50 to-cyan-50">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="size-8 animate-spin text-violet-600" />
          <p className="text-slate-600">Loading LedgerLearn...</p>
        </div>
      </div>
    );
  }

  // Show login/signup screen if not authenticated
  if (!isUserLoggedIn) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-violet-50 via-indigo-50 to-cyan-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          {/* Logo */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 mb-4">
              <BookOpen className="size-8 text-white" />
            </div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-violet-700 via-indigo-700 to-cyan-600 bg-clip-text text-transparent">
              LedgerLearn
            </h1>
            <p className="text-slate-600 mt-2">Master accounting with AI-powered practice</p>
          </div>

          {/* Auth Card */}
          <Card className="border-violet-100 shadow-xl">
            <CardHeader className="space-y-1">
              <CardTitle className="text-2xl text-center">
                {authMode === "login" ? "Welcome back" : "Create an account"}
              </CardTitle>
              <CardDescription className="text-center">
                {authMode === "login"
                  ? "Sign in to access your practice sessions"
                  : "Sign up to start learning accounting"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Error Alert */}
              {authError && (
                <Alert className="bg-rose-50 border-rose-200 text-rose-700">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{authError}</AlertDescription>
                </Alert>
              )}

              {/* Display Name (Signup only) */}
              {authMode === "signup" && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Display Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                    <Input
                      type="text"
                      placeholder="Your name"
                      value={authDisplayName}
                      onChange={(e) => setAuthDisplayName(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>
              )}

              {/* Email */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                  <Input
                    type="email"
                    placeholder="you@example.com"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder={authMode === "signup" ? "At least 6 characters" : "Enter your password"}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="pl-10 pr-10"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        authMode === "login" ? handleLogin() : handleSignup();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <Button
                className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
                onClick={authMode === "login" ? handleLogin : handleSignup}
                disabled={isAuthLoading}
              >
                {isAuthLoading ? (
                  <Loader2 className="size-4 animate-spin mr-2" />
                ) : authMode === "login" ? (
                  "Sign In"
                ) : (
                  "Create Account"
                )}
              </Button>

              {/* Toggle Mode */}
              <div className="text-center text-sm text-slate-600">
                {authMode === "login" ? (
                  <>
                    Don't have an account?{" "}
                    <button
                      onClick={() => {
                        setAuthMode("signup");
                        setAuthError("");
                      }}
                      className="text-violet-600 hover:text-violet-700 font-medium"
                    >
                      Sign up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      onClick={() => {
                        setAuthMode("login");
                        setAuthError("");
                      }}
                      className="text-violet-600 hover:text-violet-700 font-medium"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </CardContent>
            <CardFooter className="flex flex-col space-y-4 pt-0">
              <div className="relative w-full">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-2 text-slate-500">Features</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 w-full text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3 text-emerald-500" />
                  <span>AI-powered analysis</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3 text-emerald-500" />
                  <span>Practice exercises</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3 text-emerald-500" />
                  <span>Track progress</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3 text-emerald-500" />
                  <span>Premium features</span>
                </div>
              </div>
            </CardFooter>
          </Card>

          {/* Footer */}
          <p className="text-center text-xs text-slate-500 mt-6">
            By signing up, you agree to our Terms of Service and Privacy Policy
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-50 via-indigo-50 to-cyan-50 flex">
      {/* Sidebar */}
      <aside
        className={cn(
          "fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white/90 backdrop-blur-lg border-r border-violet-100 shadow-lg transition-transform duration-300",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0 lg:w-0 lg:overflow-hidden"
        )}
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="p-4 border-b border-violet-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600">
                  <BookOpen className="size-5 text-white" />
                </div>
                <h1 className="text-xl font-bold bg-gradient-to-r from-violet-700 to-indigo-700 bg-clip-text text-transparent">
                  LedgerLearn
                </h1>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="lg:hidden"
                onClick={() => setSidebarOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          {/* Plan Badge with Toggle */}
          <div className="p-4 space-y-3">
            {isPremium ? (
              <div className="p-3 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 text-white">
                <div className="flex items-center gap-2">
                  <Crown className="size-5" />
                  <span className="font-semibold">Premium Active</span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 text-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap className="size-4" />
                    <span className="text-sm font-medium">Free Plan</span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs bg-white/20 hover:bg-white/30 text-white border-0"
                    onClick={() => setShowUpgradeModal(true)}
                  >
                    Upgrade
                  </Button>
                </div>
              </div>
            )}

            {/* Plan Toggle Switch */}
            <div
              onClick={handleTogglePlan}
              className="flex items-center justify-between p-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2">
                {isPremium ? (
                  <ToggleRight className="size-4 text-emerald-600" />
                ) : (
                  <ToggleLeft className="size-4 text-slate-500" />
                )}
                <span className="text-xs font-medium text-slate-700">
                  {isPremium ? "Premium" : "Core"}
                </span>
              </div>
              <Switch
                checked={isPremium}
                onCheckedChange={handleTogglePlan}
                className="data-[state=checked]:bg-emerald-500"
              />
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 px-2">
                Main Menu
              </p>
              <Button
                variant={activeView === "home" ? "secondary" : "ghost"}
                className={cn(
                  "w-full justify-start gap-3",
                  activeView === "home" && "bg-violet-100 text-violet-700 hover:bg-violet-100"
                )}
                onClick={() => setActiveView("home")}
              >
                <Home className="size-4" />
                Dashboard
              </Button>
              <Button
                variant={activeView === "practical" ? "secondary" : "ghost"}
                className={cn(
                  "w-full justify-start gap-3",
                  activeView === "practical" && "bg-emerald-100 text-emerald-700 hover:bg-emerald-100",
                  !isPremium && "opacity-60"
                )}
                onClick={() => {
                  if (isPremium) {
                    setActiveView("practical");
                  } else {
                    requirePremium("Practical Test");
                  }
                }}
              >
                <ClipboardList className="size-4" />
                Practical Test
                {!isPremium && <Lock className="size-3 ml-auto" />}
              </Button>
              <Button
                variant={activeView === "history" ? "secondary" : "ghost"}
                className={cn(
                  "w-full justify-start gap-3",
                  activeView === "history" && "bg-violet-100 text-violet-700 hover:bg-violet-100",
                  !isPremium && "opacity-60"
                )}
                onClick={() => {
                  if (isPremium) {
                    setActiveView("history");
                  } else {
                    requirePremium("View practice history");
                  }
                }}
              >
                <History className="size-4" />
                Practice History
                {!isPremium && <Lock className="size-3 ml-auto" />}
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start gap-3 opacity-60"
                onClick={() => requirePremium("Analytics dashboard")}
              >
                <BarChart3 className="size-4" />
                Analytics
                {!isPremium && <Lock className="size-3 ml-auto" />}
              </Button>
            </div>

            <div className="space-y-1 mt-6">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 px-2">
                Features
              </p>
              <Button
                variant="ghost"
                className={cn("w-full justify-start gap-3", !isPremium && "opacity-60")}
                onClick={() => handleExport()}
              >
                <Download className="size-4" />
                Export Tests
                {!isPremium && <Lock className="size-3 ml-auto" />}
              </Button>
              <Button
                variant="ghost"
                className={cn("w-full justify-start gap-3", !isPremium && "opacity-60")}
                onClick={() => handleRetry()}
              >
                <RefreshCw className="size-4" />
                Retry Variations
                {!isPremium && <Lock className="size-3 ml-auto" />}
              </Button>
            </div>

            <div className="space-y-1 mt-6">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 px-2">
                Support
              </p>
              <Button
                variant={activeView === "settings" ? "secondary" : "ghost"}
                className={cn(
                  "w-full justify-start gap-3",
                  activeView === "settings" && "bg-violet-100 text-violet-700 hover:bg-violet-100"
                )}
                onClick={() => setActiveView("settings")}
              >
                <Settings className="size-4" />
                Settings
              </Button>
              <Button variant="ghost" className="w-full justify-start gap-3">
                <HelpCircle className="size-4" />
                Help & FAQs
              </Button>
            </div>
          </nav>

          {/* Upload Stats */}
          {!isPremium && (
            <div className="p-4 border-t border-violet-100">
              <div className="p-3 rounded-lg bg-gradient-to-r from-violet-50 to-indigo-50">
                <p className="text-xs font-medium text-slate-600 mb-2">Daily Upload</p>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-violet-700">
                    {canUploadToday ? "1 remaining" : "0 remaining"}
                  </span>
                  {!canUploadToday && timeUntilNextUpload && (
                    <span className="text-xs text-slate-500">
                      <Clock className="size-3 inline mr-1" />
                      {timeUntilNextUpload}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* User Info & Logout */}
          {localUser && (
            <div className="p-4 border-t border-violet-100">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center text-white font-semibold">
                  {localUser.displayName.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{localUser.displayName}</p>
                  <p className="text-xs text-slate-500 truncate">{localUser.email}</p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                onClick={handleLogout}
              >
                <LogOut className="size-4 mr-2" />
                Sign Out
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-h-screen">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-lg border-b border-violet-100">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="lg:hidden"
              >
                <Menu className="size-5" />
              </Button>
              <h2 className="text-lg font-semibold text-slate-800">
                {activeView === "home" && (currentSession ? "Practice Exercise" : "Dashboard")}
                {activeView === "practical" && "Practical Test"}
                {activeView === "history" && "Practice History"}
                {activeView === "settings" && "Settings"}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {!isPremium && (
                <Button
                  size="sm"
                  onClick={() => setShowUpgradeModal(true)}
                  className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
                >
                  <Crown className="size-4 mr-1" />
                  Go Premium
                </Button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
        {activeView === "home" && !currentSession && (
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold mb-3 bg-gradient-to-r from-violet-700 via-indigo-700 to-cyan-600 bg-clip-text text-transparent">
                Master Accounting with AI-Powered Practice
              </h2>
              <p className="text-slate-600 text-lg">
                Upload your accounting PDFs and practice with interactive drag-and-drop exercises
              </p>
            </div>

            <Card className="mb-6 border-violet-100 shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-violet-700">
                  <Upload className="size-5" />
                  Upload Your Accounting PDF
                </CardTitle>
                <CardDescription>
                  {isPremium
                    ? "Unlimited uploads with Premium"
                    : canUploadToday
                    ? "1 free upload per day"
                    : `Next upload available in ${timeUntilNextUpload}`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {isUploading ? (
                  <div className="space-y-4">
                    <Progress value={uploadProgress} className="h-2 bg-violet-100" />
                    <p className="text-sm text-center text-slate-600">
                      {uploadProgress < 30
                        ? "Preparing upload..."
                        : uploadProgress < 50
                        ? "Uploading file..."
                        : uploadProgress < 80
                        ? "Analyzing with AI..."
                        : "Generating exercise..."}
                    </p>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "border-2 border-dashed rounded-xl p-8 text-center transition-all",
                      canUploadToday
                        ? "border-violet-200 hover:border-violet-400 hover:bg-violet-50/50 cursor-pointer"
                        : "border-slate-200 bg-slate-50 cursor-not-allowed"
                    )}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (canUploadToday) {
                        e.currentTarget.classList.add("border-violet-500", "bg-violet-50");
                      }
                    }}
                    onDragLeave={(e) => {
                      e.currentTarget.classList.remove("border-violet-500", "bg-violet-50");
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.currentTarget.classList.remove("border-violet-500", "bg-violet-50");
                      if (canUploadToday && e.dataTransfer.files[0]) {
                        handleFileUpload(e.dataTransfer.files[0]);
                      }
                    }}
                    onClick={() => {
                      if (!canUploadToday) {
                        requirePremium("Unlimited uploads");
                        return;
                      }
                      const input = document.createElement("input");
                      input.type = "file";
                      input.accept = ".pdf";
                      input.onchange = (e) => {
                        const file = (e.target as HTMLInputElement).files?.[0];
                        if (file) handleFileUpload(file);
                      };
                      input.click();
                    }}
                  >
                    {canUploadToday ? (
                      <>
                        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-br from-violet-100 to-indigo-100 flex items-center justify-center">
                          <FileText className="size-8 text-violet-600" />
                        </div>
                        <p className="text-lg font-semibold text-slate-800 mb-1">
                          Drop your PDF here or click to browse
                        </p>
                        <p className="text-sm text-slate-500">
                          Supports accounting textbooks, problem sets, and exam materials
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-100 flex items-center justify-center">
                          <Clock className="size-8 text-slate-400" />
                        </div>
                        <p className="text-lg font-semibold text-slate-700 mb-1">Daily upload limit reached</p>
                        <p className="text-sm text-slate-500 mb-4">
                          Next upload in {timeUntilNextUpload}
                        </p>
                        <Button
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowUpgradeModal(true);
                          }}
                          className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
                        >
                          <Crown className="size-4 mr-1" />
                          Upgrade for Unlimited
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="grid md:grid-cols-3 gap-4 mb-6">
              <Card
                className={cn(
                  "cursor-pointer transition-all hover:shadow-lg border-0 bg-gradient-to-br",
                  isPremium
                    ? "from-cyan-50 to-teal-50 hover:from-cyan-100 hover:to-teal-100"
                    : "from-slate-50 to-slate-100 opacity-75"
                )}
                onClick={handleViewHistory}
              >
                <CardContent className="pt-6">
                  <div className="flex items-center gap-3">
                    <div className={cn("p-2.5 rounded-xl", isPremium ? "bg-cyan-500" : "bg-slate-300")}>
                      <History className="size-5 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800">Practice History</p>
                      <p className="text-sm text-slate-500">
                        {isPremium ? `${practiceHistory.length} exercises` : "Premium feature"}
                      </p>
                    </div>
                    {!isPremium && <Lock className="size-4 text-slate-400 ml-auto" />}
                  </div>
                </CardContent>
              </Card>

              <Card
                className={cn(
                  "cursor-pointer transition-all hover:shadow-lg border-0 bg-gradient-to-br",
                  isPremium
                    ? "from-rose-50 to-pink-50 hover:from-rose-100 hover:to-pink-100"
                    : "from-slate-50 to-slate-100 opacity-75"
                )}
                onClick={handleExport}
              >
                <CardContent className="pt-6">
                  <div className="flex items-center gap-3">
                    <div className={cn("p-2.5 rounded-xl", isPremium ? "bg-rose-500" : "bg-slate-300")}>
                      <Download className="size-5 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800">Export Tests</p>
                      <p className="text-sm text-slate-500">
                        {isPremium ? "Download for offline" : "Premium feature"}
                      </p>
                    </div>
                    {!isPremium && <Lock className="size-4 text-slate-400 ml-auto" />}
                  </div>
                </CardContent>
              </Card>

              <Card
                className={cn(
                  "cursor-pointer transition-all hover:shadow-lg border-0 bg-gradient-to-br",
                  isPremium
                    ? "from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100"
                    : "from-slate-50 to-slate-100 opacity-75"
                )}
                onClick={handleRetry}
              >
                <CardContent className="pt-6">
                  <div className="flex items-center gap-3">
                    <div className={cn("p-2.5 rounded-xl", isPremium ? "bg-amber-500" : "bg-slate-300")}>
                      <RefreshCw className="size-5 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800">Retry Variations</p>
                      <p className="text-sm text-slate-500">
                        {isPremium ? "Practice with variations" : "Premium feature"}
                      </p>
                    </div>
                    {!isPremium && <Lock className="size-4 text-slate-400 ml-auto" />}
                  </div>
                </CardContent>
              </Card>
            </div>

            {!isPremium && (
              <Alert className="bg-gradient-to-r from-violet-50 via-indigo-50 to-cyan-50 border-violet-200">
                <Crown className="size-4 text-violet-600" />
                <AlertTitle className="text-violet-800">Upgrade to Premium</AlertTitle>
                <AlertDescription className="text-violet-700">
                  Get unlimited uploads, detailed AI explanations, progress saving, and more!
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        {activeView === "home" && currentSession && (
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold mb-1 text-violet-800">Theory Questions</h2>
                <p className="text-slate-600">
                  {currentSession.exercise.type === "journal_entry"
                    ? "Journal Entry Concepts"
                    : currentSession.exercise.type === "t_account"
                    ? "T-Account Theory"
                    : "Financial Statement Classification"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => setCurrentSession(null)}>
                  New Exercise
                </Button>
                {isPremium && (
                  <Button variant="outline" onClick={handleSaveProgress}>
                    Save Progress
                  </Button>
                )}
              </div>
            </div>

            <Card className="mb-6 border-violet-100 shadow-md">
              <CardHeader className="bg-gradient-to-r from-violet-50 to-indigo-50">
                <CardTitle className="text-violet-700">Question</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-lg text-slate-700">{currentSession.exercise.question}</p>
              </CardContent>
            </Card>

            {/* Theory-based multiple choice questions */}
            <div className="space-y-4 mb-6">
              {currentSession.exercise.items.map((item, index) => (
                <Card key={item.id} className="border-slate-200 shadow-sm">
                  <CardContent className="pt-4">
                    <div className="flex items-start gap-4">
                      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-violet-100 flex items-center justify-center">
                        <span className="text-sm font-semibold text-violet-700">{index + 1}</span>
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-slate-800 mb-3">{item.content}</p>
                        <p className="text-sm text-slate-600 mb-3">
                          Which category does this item belong to?
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {currentSession.exercise.dropZones.map((zone) => (
                            <Button
                              key={zone.id}
                              variant="outline"
                              size="sm"
                              className={cn(
                                "transition-all",
                                currentSession.userAnswers[zone.id]?.includes(item.id)
                                  ? zone.correctItems.includes(item.id)
                                    ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                                    : "bg-rose-100 border-rose-300 text-rose-700"
                                  : "hover:bg-violet-50 hover:border-violet-300"
                              )}
                              onClick={() => {
                                if (currentSession.isCompleted) return;
                                const isCorrect = zone.correctItems.includes(item.id);
                                setFeedback({ zoneId: zone.id, correct: isCorrect });
                                setTimeout(() => setFeedback(null), 1500);

                                const updatedZones = currentSession.exercise.dropZones.map((z) => {
                                  if (z.id === zone.id) {
                                    const alreadyHas = z.items.some((i) => i.id === item.id);
                                    if (!alreadyHas) {
                                      return { ...z, items: [...z.items, item] };
                                    }
                                  }
                                  return z;
                                });

                                const remainingItems = currentSession.exercise.items.filter(
                                  (i) => i.id !== item.id
                                );

                                const newUserAnswers = {
                                  ...currentSession.userAnswers,
                                  [zone.id]: [...(currentSession.userAnswers[zone.id] || []), item.id],
                                };

                                const allItemsAnswered = remainingItems.length === 0;
                                let score = 0;
                                if (allItemsAnswered) {
                                  let correctCount = 0;
                                  let totalCount = 0;
                                  for (const z of updatedZones) {
                                    for (const zItem of z.items) {
                                      totalCount++;
                                      if (z.correctItems.includes(zItem.id)) {
                                        correctCount++;
                                      }
                                    }
                                  }
                                  score = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
                                }

                                setCurrentSession({
                                  ...currentSession,
                                  exercise: {
                                    ...currentSession.exercise,
                                    items: remainingItems,
                                    dropZones: updatedZones,
                                  },
                                  userAnswers: newUserAnswers,
                                  isCompleted: allItemsAnswered,
                                  score,
                                });
                              }}
                            >
                              {zone.label}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}

              {currentSession.exercise.items.length === 0 && !currentSession.isCompleted && (
                <div className="text-center py-8">
                  <CheckCircle2 className="size-12 mx-auto mb-2 text-emerald-400" />
                  <p className="text-emerald-600 font-medium">All questions answered!</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3 mb-6">
              <Button
                variant="outline"
                onClick={handleGetHint}
                className="border-amber-200 hover:bg-amber-50 hover:border-amber-300 text-amber-700"
              >
                <Lightbulb className="size-4 mr-2" />
                Get Hint
              </Button>
              <Button
                variant="outline"
                onClick={handleGetExplanation}
                disabled={chatMutation.isPending}
                className={cn(
                  isPremium
                    ? "border-violet-200 hover:bg-violet-50 hover:border-violet-300 text-violet-700"
                    : "border-slate-200 text-slate-500"
                )}
              >
                {chatMutation.isPending ? (
                  <Loader2 className="size-4 mr-2 animate-spin" />
                ) : (
                  <BookOpen className="size-4 mr-2" />
                )}
                {isPremium ? "Get Explanation" : "Get Explanation (Premium)"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (isPremium) {
                    setActiveView("practical");
                  } else {
                    requirePremium("Practical Test");
                  }
                }}
                className={cn(
                  "border-emerald-200 hover:bg-emerald-50 hover:border-emerald-300 text-emerald-700",
                  !isPremium && "opacity-60"
                )}
              >
                <ClipboardList className="size-4 mr-2" />
                Try Practical Test
                {!isPremium && <Lock className="size-3 ml-1" />}
              </Button>
            </div>

            {currentSession.isCompleted && (
              <Card className="bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200">
                <CardContent className="pt-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 rounded-full bg-emerald-100">
                      <CheckCircle2 className="size-8 text-emerald-600" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-xl font-bold text-emerald-800">Theory Test Complete!</h3>
                      <p className="text-emerald-700">
                        You scored {currentSession.score}% on this exercise
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {isPremium && (
                        <Button onClick={handleSaveProgress} variant="outline">
                          Save to History
                        </Button>
                      )}
                      {isPremium ? (
                        <Button
                          onClick={() => setActiveView("practical")}
                          className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
                        >
                          <ClipboardList className="size-4 mr-2" />
                          Take Practical Test
                        </Button>
                      ) : (
                        <Button
                          onClick={() => requirePremium("Practical Test")}
                          variant="outline"
                          className="opacity-60"
                        >
                          <ClipboardList className="size-4 mr-2" />
                          Practical Test
                          <Lock className="size-3 ml-1" />
                        </Button>
                      )}
                      <Button
                        onClick={() => setCurrentSession(null)}
                        variant="outline"
                      >
                        <ChevronRight className="size-4 mr-2" />
                        Next Exercise
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Practical Test View */}
        {activeView === "practical" && (
          <div className="max-w-6xl mx-auto">
            {!isPremium ? (
              <Card className="max-w-2xl mx-auto mt-12 border-violet-200">
                <CardHeader className="bg-gradient-to-r from-violet-50 to-indigo-50 text-center">
                  <div className="mx-auto p-4 rounded-full bg-gradient-to-br from-amber-400 to-orange-400 mb-4 w-fit">
                    <Crown className="size-8 text-white" />
                  </div>
                  <CardTitle className="text-2xl text-violet-800">Premium Feature</CardTitle>
                  <CardDescription className="text-violet-600">
                    Practical Test is a premium-only feature
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <p className="text-slate-600 text-center mb-6">
                    Upgrade to Premium to unlock hands-on practical accounting tests with AI-powered marking,
                    PDF analysis, and detailed feedback.
                  </p>
                  <div className="grid grid-cols-2 gap-2 mb-6">
                    {["Upload accounting PDFs", "AI test type detection", "Drag-and-drop exercises", "AI-powered marking"].map((feature) => (
                      <div key={feature} className="flex items-center gap-2">
                        <CheckCircle2 className="size-4 text-emerald-500 flex-shrink-0" />
                        <span className="text-sm text-slate-600">{feature}</span>
                      </div>
                    ))}
                  </div>
                  <Button
                    className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
                    onClick={() => setShowUpgradeModal(true)}
                  >
                    <Crown className="size-4 mr-2" />
                    Upgrade to Premium
                  </Button>
                </CardContent>
              </Card>
            ) : !practicalTestSession ? (
              <>
                <div className="text-center mb-8">
                  <h2 className="text-3xl font-bold mb-3 bg-gradient-to-r from-emerald-700 via-teal-700 to-cyan-600 bg-clip-text text-transparent">
                    Practical Accounting Test
                  </h2>
                  <p className="text-slate-600 text-lg">
                    Upload an image of your accounting document or choose a practice exercise
                  </p>
                </div>

                {/* Document Upload Section */}
                <Card className="mb-6 border-emerald-100 shadow-lg">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-emerald-700">
                      <Upload className="size-5" />
                      Upload Accounting Document
                    </CardTitle>
                    <CardDescription>
                      Upload an image (PNG, JPG) of your accounting document. AI will detect the test type (General Ledger, Debtors List, Creditors List, Cash Book, or Trial Balance).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {practicalPdfUploading ? (
                      <div className="space-y-4">
                        <Progress value={practicalPdfProgress} className="h-2 bg-emerald-100" />
                        <p className="text-sm text-center text-slate-600">
                          {practicalPdfProgress < 30
                            ? "Preparing upload..."
                            : practicalPdfProgress < 50
                            ? "Uploading file..."
                            : practicalPdfProgress < 80
                            ? "AI analyzing document type..."
                            : "Extracting transactions..."}
                        </p>
                        <div className="flex items-center justify-center gap-2 text-emerald-600">
                          <Loader2 className="size-4 animate-spin" />
                          <span className="text-sm">Detecting test type and extracting entries...</span>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "border-2 border-dashed rounded-xl p-8 text-center transition-all",
                          canUploadToday
                            ? "border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50/50 cursor-pointer"
                            : "border-slate-200 bg-slate-50 cursor-not-allowed"
                        )}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (canUploadToday) {
                            e.currentTarget.classList.add("border-emerald-500", "bg-emerald-50");
                          }
                        }}
                        onDragLeave={(e) => {
                          e.currentTarget.classList.remove("border-emerald-500", "bg-emerald-50");
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.currentTarget.classList.remove("border-emerald-500", "bg-emerald-50");
                          if (canUploadToday && e.dataTransfer.files[0]) {
                            handlePracticalPdfUpload(e.dataTransfer.files[0]);
                          }
                        }}
                        onClick={() => {
                          if (!canUploadToday) {
                            requirePremium("Unlimited uploads");
                            return;
                          }
                          const input = document.createElement("input");
                          input.type = "file";
                          input.accept = "image/*,.pdf";
                          input.onchange = (e) => {
                            const file = (e.target as HTMLInputElement).files?.[0];
                            if (file) handlePracticalPdfUpload(file);
                          };
                          input.click();
                        }}
                      >
                        {canUploadToday ? (
                          <>
                            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-br from-emerald-100 to-teal-100 flex items-center justify-center">
                              <Sparkles className="size-8 text-emerald-600" />
                            </div>
                            <p className="text-lg font-semibold text-slate-800 mb-1">
                              Drop your accounting document image here
                            </p>
                            <p className="text-sm text-slate-500 mb-3">
                              Upload a screenshot or photo (PNG, JPG) - AI will detect the test type
                            </p>
                            <div className="flex flex-wrap justify-center gap-2 text-xs">
                              <Badge variant="outline" className="border-emerald-200 text-emerald-700">General Ledger</Badge>
                              <Badge variant="outline" className="border-cyan-200 text-cyan-700">Debtors List</Badge>
                              <Badge variant="outline" className="border-violet-200 text-violet-700">Creditors List</Badge>
                              <Badge variant="outline" className="border-amber-200 text-amber-700">Cash Book</Badge>
                              <Badge variant="outline" className="border-rose-200 text-rose-700">Trial Balance</Badge>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-100 flex items-center justify-center">
                              <Clock className="size-8 text-slate-400" />
                            </div>
                            <p className="text-lg font-semibold text-slate-700 mb-1">Daily upload limit reached</p>
                            <p className="text-sm text-slate-500 mb-4">
                              Next upload in {timeUntilNextUpload}
                            </p>
                            <Button
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowUpgradeModal(true);
                              }}
                              className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
                            >
                              <Crown className="size-4 mr-1" />
                              Upgrade for Unlimited
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Detected Test Type Indicator */}
                {detectedTestType && !practicalTestSession && (
                  <Alert className="mb-6 bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-300">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <AlertTitle className="text-emerald-800">
                      Detected: {detectedTestType.testType.replace(/_/g, " ").toUpperCase()}
                    </AlertTitle>
                    <AlertDescription className="text-emerald-700">
                      Confidence: {Math.round(detectedTestType.confidence * 100)}% -
                      Found {detectedTestType.transactions.length} transactions
                      {detectedTestType.relevantAccounts && detectedTestType.relevantAccounts.length > 0 && (
                        <span> with {detectedTestType.relevantAccounts.length} relevant T-accounts</span>
                      )}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="relative my-8">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200"></div>
                  </div>
                  <div className="relative flex justify-center text-sm">
                    <span className="px-4 bg-gradient-to-br from-violet-50 via-indigo-50 to-cyan-50 text-slate-500">
                      or choose a practice exercise
                    </span>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                  <Card
                    className="cursor-pointer transition-all hover:shadow-lg border-2 border-transparent hover:border-emerald-300 bg-gradient-to-br from-emerald-50 to-teal-50"
                    onClick={() => handleStartPracticalTest("general_ledger")}
                  >
                    <CardContent className="pt-6">
                      <div className="flex flex-col items-center text-center gap-3">
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500">
                          <Calculator className="size-8 text-white" />
                        </div>
                        <div>
                          <p className="font-semibold text-lg text-slate-800">General Ledger</p>
                          <p className="text-sm text-slate-500 mt-1">
                            Post transactions and maintain account balances
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card
                    className="cursor-pointer transition-all hover:shadow-lg border-2 border-transparent hover:border-cyan-300 bg-gradient-to-br from-cyan-50 to-blue-50"
                    onClick={() => handleStartPracticalTest("debtors_ledger")}
                  >
                    <CardContent className="pt-6">
                      <div className="flex flex-col items-center text-center gap-3">
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-500">
                          <Users className="size-8 text-white" />
                        </div>
                        <div>
                          <p className="font-semibold text-lg text-slate-800">Debtors Ledger</p>
                          <p className="text-sm text-slate-500 mt-1">
                            Track customer accounts and receivables
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card
                    className="cursor-pointer transition-all hover:shadow-lg border-2 border-transparent hover:border-violet-300 bg-gradient-to-br from-violet-50 to-purple-50"
                    onClick={() => handleStartPracticalTest("creditors_ledger")}
                  >
                    <CardContent className="pt-6">
                      <div className="flex flex-col items-center text-center gap-3">
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-500">
                          <Building2 className="size-8 text-white" />
                        </div>
                        <div>
                          <p className="font-semibold text-lg text-slate-800">Creditors Ledger</p>
                          <p className="text-sm text-slate-500 mt-1">
                            Manage supplier accounts and payables
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card
                    className="cursor-pointer transition-all hover:shadow-lg border-2 border-transparent hover:border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50"
                    onClick={() => handleStartPracticalTest("accounting_equation")}
                  >
                    <CardContent className="pt-6">
                      <div className="flex flex-col items-center text-center gap-3">
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500">
                          <PiggyBank className="size-8 text-white" />
                        </div>
                        <div>
                          <p className="font-semibold text-lg text-slate-800">Accounting Equation</p>
                          <p className="text-sm text-slate-500 mt-1">
                            Analyze debit/credit effects on A = L + OE
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card
                    className="cursor-pointer transition-all hover:shadow-lg border-2 border-transparent hover:border-rose-300 bg-gradient-to-br from-rose-50 to-pink-50"
                    onClick={() => handleStartPracticalTest("trial_balance")}
                  >
                    <CardContent className="pt-6">
                      <div className="flex flex-col items-center text-center gap-3">
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-rose-500 to-pink-500">
                          <TrendingUp className="size-8 text-white" />
                        </div>
                        <div>
                          <p className="font-semibold text-lg text-slate-800">Trial Balance</p>
                          <p className="text-sm text-slate-500 mt-1">
                            Prepare and balance trial balance statements
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Alert className="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border-emerald-200">
                  <FileSpreadsheet className="size-4 text-emerald-600" />
                  <AlertTitle className="text-emerald-800">AI-Powered Marking</AlertTitle>
                  <AlertDescription className="text-emerald-700">
                    Complete exercises using drag-and-drop, then submit for instant AI feedback. Each transaction has proper double-entry bookkeeping (debit and credit).
                  </AlertDescription>
                </Alert>

                <Alert className="mt-4 bg-gradient-to-r from-blue-50 via-indigo-50 to-violet-50 border-blue-200">
                  <Lightbulb className="size-4 text-blue-600" />
                  <AlertTitle className="text-blue-800">Tip: Uploading Documents</AlertTitle>
                  <AlertDescription className="text-blue-700">
                    For best results, take a clear screenshot or photo of your accounting document and upload it as an image (PNG, JPG). The AI will automatically detect the type of test and extract transactions.
                  </AlertDescription>
                </Alert>
              </>
            ) : (
              <PracticalTestExercise
                session={practicalTestSession}
                onUpdateSession={setPracticalTestSession}
                accountEntries={accountEntries}
                onUpdateEntries={setAccountEntries}
                aiMarkingResults={aiMarkingResults}
                isMarking={isMarking}
                onSubmitForMarking={handleSubmitForMarking}
                onReset={handleResetPracticalTest}
                tAccounts={tAccounts}
                onUpdateTAccounts={setTAccounts}
                detectedTestType={detectedTestType}
              />
            )}
          </div>
        )}

        {/* History View */}
        {activeView === "history" && isPremium && (
          <div className="max-w-4xl mx-auto">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <History className="size-5 text-violet-600" />
                  Your Practice History
                </CardTitle>
                <CardDescription>Track your progress and review past exercises</CardDescription>
              </CardHeader>
              <CardContent>
                {practiceHistory.length === 0 ? (
                  <div className="text-center py-12 text-slate-500">
                    <History className="size-16 mx-auto mb-4 opacity-30" />
                    <p className="text-lg font-medium">No practice history yet</p>
                    <p className="text-sm">Complete exercises to see them here</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {practiceHistory.map((history) => (
                      <div key={history.id} className="flex items-center justify-between p-4 rounded-lg bg-gradient-to-r from-violet-50 to-indigo-50 border border-violet-100">
                        <div className="flex items-center gap-3">
                          <Badge className={history.is_correct ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}>
                            {history.exercise_type === PracticeHistoryExerciseType.JournalEntry
                              ? "Journal Entry"
                              : history.exercise_type === PracticeHistoryExerciseType.TAccount
                              ? "T-Account"
                              : "Financial Statement"}
                          </Badge>
                          <span className="text-sm text-slate-600">
                            {new Date(parseInt(history.completed_at) * 1000).toLocaleDateString()}
                          </span>
                        </div>
                        {history.is_correct ? (
                          <CheckCircle2 className="size-5 text-emerald-500" />
                        ) : (
                          <XCircle className="size-5 text-rose-500" />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Settings View */}
        {activeView === "settings" && (
          <div className="max-w-2xl mx-auto">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="size-5 text-violet-600" />
                  Settings
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Plan Toggle Card */}
                <div className="p-4 rounded-lg border-2 border-dashed border-violet-200 bg-gradient-to-r from-violet-50/50 to-indigo-50/50">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                        {isPremium ? (
                          <ToggleRight className="size-5 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="size-5 text-slate-500" />
                        )}
                        Switch Plan
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">Demo mode: freely toggle between plans</p>
                    </div>
                    <Switch
                      checked={isPremium}
                      onCheckedChange={handleTogglePlan}
                      className="data-[state=checked]:bg-emerald-500 scale-125"
                    />
                  </div>
                  <div className="flex gap-3">
                    <div
                      onClick={() => !isPremium || handleTogglePlan()}
                      className={cn(
                        "flex-1 p-3 rounded-lg border-2 cursor-pointer transition-all",
                        !isPremium
                          ? "border-violet-400 bg-violet-100"
                          : "border-slate-200 bg-white hover:border-violet-200"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <Zap className={cn("size-4", !isPremium ? "text-violet-600" : "text-slate-400")} />
                        <span className={cn("font-medium", !isPremium ? "text-violet-700" : "text-slate-600")}>
                          Core
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">1 upload/day</p>
                    </div>
                    <div
                      onClick={() => isPremium || handleTogglePlan()}
                      className={cn(
                        "flex-1 p-3 rounded-lg border-2 cursor-pointer transition-all",
                        isPremium
                          ? "border-emerald-400 bg-emerald-100"
                          : "border-slate-200 bg-white hover:border-emerald-200"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <Crown className={cn("size-4", isPremium ? "text-emerald-600" : "text-slate-400")} />
                        <span className={cn("font-medium", isPremium ? "text-emerald-700" : "text-slate-600")}>
                          Premium
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">Unlimited access</p>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-gradient-to-r from-violet-50 to-indigo-50 border border-violet-100">
                  <h3 className="font-semibold text-slate-800 mb-2">Account Status</h3>
                  <p className="text-sm text-slate-600">
                    {isPremium ? "You're on the Premium plan with unlimited access." : "You're on the free Core plan with limited uploads."}
                  </p>
                  {!isPremium && (
                    <Button
                      className="mt-3 bg-gradient-to-r from-violet-600 to-indigo-600"
                      onClick={() => setShowUpgradeModal(true)}
                    >
                      <Crown className="size-4 mr-2" />
                      Upgrade to Premium
                    </Button>
                  )}
                </div>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <h3 className="font-semibold text-slate-800 mb-2">Upload Statistics</h3>
                  <p className="text-sm text-slate-600">
                    Total uploads: {uploadTracking.length}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
        </main>
      </div>

      <Dialog open={showUpgradeModal} onOpenChange={setShowUpgradeModal}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Crown className="size-5 text-violet-600" />
              Upgrade to Premium
            </DialogTitle>
            <DialogDescription>
              {upgradeFeature
                ? `"${upgradeFeature}" is a Premium feature.`
                : "Unlock all features with Premium."}
            </DialogDescription>
          </DialogHeader>

          {/* Pricing Toggle */}
          <div className="flex justify-center gap-2 py-2">
            <Button
              variant={selectedPlan === "monthly" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedPlan("monthly")}
              className={selectedPlan === "monthly" ? "bg-violet-600 hover:bg-violet-700" : ""}
            >
              Monthly
            </Button>
            <Button
              variant={selectedPlan === "yearly" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedPlan("yearly")}
              className={selectedPlan === "yearly" ? "bg-violet-600 hover:bg-violet-700" : ""}
            >
              Yearly
              <Badge className="ml-2 bg-emerald-500 text-xs">Save 50%</Badge>
            </Button>
          </div>

          {/* Pricing Cards */}
          <div className="grid gap-4 py-4">
            {selectedPlan === "monthly" ? (
              <div className="p-4 rounded-xl border-2 border-violet-200 bg-gradient-to-r from-violet-50 to-indigo-50">
                <div className="flex items-baseline gap-1 mb-2">
                  <span className="text-3xl font-bold text-violet-700">$9.99</span>
                  <span className="text-slate-500">/month</span>
                </div>
                <p className="text-sm text-slate-600 mb-3">Billed monthly, cancel anytime</p>
              </div>
            ) : (
              <div className="p-4 rounded-xl border-2 border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50">
                <div className="flex items-baseline gap-1 mb-2">
                  <span className="text-3xl font-bold text-emerald-700">$60</span>
                  <span className="text-slate-500">/year</span>
                </div>
                <p className="text-sm text-slate-600 mb-1">That's just $5/month!</p>
                <p className="text-xs text-emerald-600 font-medium">Save $59.88 compared to monthly</p>
              </div>
            )}
          </div>

          {/* Features List */}
          <div className="grid grid-cols-2 gap-2 py-2">
            {[
              "Unlimited PDF uploads",
              "Detailed AI explanations",
              "Mistake analysis",
              "Save practice history",
              "Export practice tests",
              "Problem variations",
              "Practical Test access",
              "Analytics dashboard",
            ].map((feature) => (
              <div key={feature} className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-500 flex-shrink-0" />
                <span className="text-xs text-slate-600">{feature}</span>
              </div>
            ))}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setShowUpgradeModal(false)}>
              Maybe Later
            </Button>
            <Button
              className={cn(
                "px-6",
                selectedPlan === "yearly"
                  ? "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600"
                  : "bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
              )}
              onClick={() => {
                alert(`Subscribing to ${selectedPlan === "monthly" ? "$9.99/month" : "$60/year"} plan`);
                setShowUpgradeModal(false);
              }}
            >
              {selectedPlan === "monthly" ? "Subscribe $9.99/mo" : "Subscribe $60/yr"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showHistoryModal} onOpenChange={setShowHistoryModal}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="size-5" />
              Practice History
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="h-[400px] pr-4">
            {practiceHistory.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <History className="size-12 mx-auto mb-4 opacity-50" />
                <p>No practice history yet</p>
                <p className="text-sm">Complete exercises to see them here</p>
              </div>
            ) : (
              <div className="space-y-3">
                {practiceHistory.map((history) => (
                  <Card key={history.id}>
                    <CardContent className="pt-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Badge variant={history.is_correct ? "default" : "secondary"}>
                            {history.exercise_type === PracticeHistoryExerciseType.JournalEntry
                              ? "Journal Entry"
                              : history.exercise_type === PracticeHistoryExerciseType.TAccount
                              ? "T-Account"
                              : "Financial Statement"}
                          </Badge>
                          <p className="text-sm text-muted-foreground mt-1">
                            {new Date(parseInt(history.completed_at) * 1000).toLocaleDateString()}
                          </p>
                        </div>
                        {history.is_correct ? (
                          <CheckCircle2 className="size-5 text-green-500" />
                        ) : (
                          <XCircle className="size-5 text-red-500" />
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      <Dialog open={showExplanation} onOpenChange={setShowExplanation}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="size-5" />
              Detailed Explanation
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="h-[400px] pr-4">
            {chatMutation.isPending ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="size-8 animate-spin text-primary" />
              </div>
            ) : (
              <div className="prose prose-sm max-w-none">
                {explanation.split("\n").map((paragraph, i) => (
                  <p key={i}>{paragraph}</p>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Export Modal */}
      <Dialog open={showExportModal} onOpenChange={setShowExportModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="size-5 text-rose-600" />
              Export Practice Test
            </DialogTitle>
            <DialogDescription>
              Download your test results and feedback in your preferred format.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {(practicalTestSession || currentSession) ? (
              <>
                <div className="p-4 rounded-lg bg-gradient-to-r from-rose-50 to-pink-50 border border-rose-200">
                  <p className="text-sm font-medium text-rose-800">
                    {practicalTestSession
                      ? `Practical Test: ${practicalTestSession.accountType.replace(/_/g, " ")}`
                      : `Theory Test: ${currentSession?.exercise.type.replace(/_/g, " ")}`}
                  </p>
                  <p className="text-xs text-rose-600 mt-1">
                    {practicalTestSession
                      ? `${practicalTestSession.transactions.length} transactions`
                      : `${currentSession?.exercise.items.length ?? 0} items remaining`}
                  </p>
                </div>

                <div className="grid gap-2">
                  <Button
                    variant="outline"
                    className="justify-start gap-3 h-auto py-3"
                    onClick={() => exportToPDF("txt")}
                    disabled={isExporting}
                  >
                    <FileText className="size-5 text-slate-600" />
                    <div className="text-left">
                      <p className="font-medium">Text File (.txt)</p>
                      <p className="text-xs text-slate-500">Simple readable format</p>
                    </div>
                  </Button>

                  <Button
                    variant="outline"
                    className="justify-start gap-3 h-auto py-3"
                    onClick={() => exportToPDF("json")}
                    disabled={isExporting}
                  >
                    <FileSpreadsheet className="size-5 text-emerald-600" />
                    <div className="text-left">
                      <p className="font-medium">JSON File (.json)</p>
                      <p className="text-xs text-slate-500">Structured data format</p>
                    </div>
                  </Button>
                </div>
              </>
            ) : (
              <div className="text-center py-8 text-slate-500">
                <FileText className="size-12 mx-auto mb-4 opacity-30" />
                <p className="font-medium">No active test session</p>
                <p className="text-sm">Start a practice test first to export results</p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowExportModal(false)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Retry Variations Modal */}
      <Dialog open={showRetryModal} onOpenChange={setShowRetryModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="size-5 text-amber-600" />
              Retry with Variations
            </DialogTitle>
            <DialogDescription>
              Practice with AI-generated variations of the same test type.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {practicalTestSession ? (
              <>
                <div className="p-4 rounded-lg bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200">
                  <p className="text-sm font-medium text-amber-800">
                    Current Test: {practicalTestSession.accountType.replace(/_/g, " ")}
                  </p>
                  <p className="text-xs text-amber-600 mt-1">
                    AI will generate new transactions while keeping the same test type and difficulty
                  </p>
                </div>

                <Alert className="bg-violet-50 border-violet-200">
                  <Sparkles className="size-4 text-violet-600" />
                  <AlertTitle className="text-violet-800 text-sm">AI-Powered Variations</AlertTitle>
                  <AlertDescription className="text-violet-700 text-xs">
                    The AI will create new realistic transactions with different amounts and descriptions to help you practice more.
                  </AlertDescription>
                </Alert>

                <Button
                  className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600"
                  onClick={generateVariation}
                  disabled={isGeneratingVariation}
                >
                  {isGeneratingVariation ? (
                    <>
                      <Loader2 className="size-4 mr-2 animate-spin" />
                      Generating Variation...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="size-4 mr-2" />
                      Generate New Variation
                    </>
                  )}
                </Button>
              </>
            ) : (
              <div className="text-center py-8 text-slate-500">
                <RefreshCw className="size-12 mx-auto mb-4 opacity-30" />
                <p className="font-medium">No active practical test</p>
                <p className="text-sm">Start a practical test first to generate variations</p>
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => {
                    setShowRetryModal(false);
                    setActiveView("practical");
                  }}
                >
                  Go to Practical Test
                </Button>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowRetryModal(false)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function generateDefaultItems(type: string): DraggableItem[] {
  if (type === "journal_entry") {
    return [
      { id: "1", content: "Cash $5,000", type: "debit" },
      { id: "2", content: "Accounts Receivable $3,000", type: "debit" },
      { id: "3", content: "Sales Revenue $8,000", type: "credit" },
    ];
  }
  if (type === "t_account") {
    return [
      { id: "1", content: "Opening Balance $10,000", type: "debit" },
      { id: "2", content: "Cash Receipt $5,000", type: "debit" },
      { id: "3", content: "Payment Made $3,000", type: "credit" },
    ];
  }
  return [
    { id: "1", content: "Equipment", type: "asset" },
    { id: "2", content: "Accounts Payable", type: "liability" },
    { id: "3", content: "Retained Earnings", type: "equity" },
    { id: "4", content: "Service Revenue", type: "revenue" },
    { id: "5", content: "Rent Expense", type: "expense" },
  ];
}

function generateDefaultDropZones(type: string): DropZone[] {
  if (type === "journal_entry") {
    return [
      { id: "debits", label: "Debits", acceptedTypes: ["debit"], items: [], correctItems: ["1", "2"] },
      { id: "credits", label: "Credits", acceptedTypes: ["credit"], items: [], correctItems: ["3"] },
    ];
  }
  if (type === "t_account") {
    return [
      { id: "left", label: "Left Side (Debit)", acceptedTypes: ["debit"], items: [], correctItems: ["1", "2"] },
      { id: "right", label: "Right Side (Credit)", acceptedTypes: ["credit"], items: [], correctItems: ["3"] },
    ];
  }
  return [
    { id: "assets", label: "Assets", acceptedTypes: ["asset"], items: [], correctItems: ["1"] },
    { id: "liabilities", label: "Liabilities", acceptedTypes: ["liability"], items: [], correctItems: ["2"] },
    { id: "equity", label: "Equity", acceptedTypes: ["equity"], items: [], correctItems: ["3"] },
    { id: "revenues", label: "Revenues", acceptedTypes: ["revenue"], items: [], correctItems: ["4"] },
    { id: "expenses", label: "Expenses", acceptedTypes: ["expense"], items: [], correctItems: ["5"] },
  ];
}

function createFallbackExercise(): Exercise {
  return {
    id: Date.now().toString(),
    type: "financial_statement",
    question:
      "Classify the following items into their correct financial statement categories: Assets, Liabilities, Equity, Revenues, or Expenses.",
    items: generateDefaultItems("financial_statement"),
    dropZones: generateDefaultDropZones("financial_statement"),
  };
}

// T-Account Input Component - Visual T-account for data entry
interface TAccountInputProps {
  accountName: string;
  debitAmount: string;
  creditAmount: string;
  onDebitChange: (amount: string) => void;
  onCreditChange: (amount: string) => void;
  isDebitSelected: boolean;
  isCreditSelected: boolean;
}

function TAccountInput({
  accountName,
  debitAmount,
  creditAmount,
  onDebitChange,
  onCreditChange,
  isDebitSelected,
  isCreditSelected,
}: TAccountInputProps) {
  return (
    <div
      className={cn(
        "border-2 rounded-lg overflow-hidden transition-all",
        isDebitSelected || isCreditSelected
          ? "border-violet-400 shadow-md"
          : "border-slate-200 hover:border-slate-300"
      )}
    >
      {/* Account Name Header */}
      <div className="bg-slate-100 px-3 py-2 border-b border-slate-200">
        <p className="text-sm font-semibold text-slate-700 text-center truncate" title={accountName}>
          {accountName}
        </p>
      </div>

      {/* T-Account Body */}
      <div className="flex divide-x divide-slate-300">
        {/* Debit Side (Left) */}
        <div
          className={cn(
            "flex-1 p-2 transition-colors",
            isDebitSelected ? "bg-emerald-50" : "bg-white hover:bg-emerald-50/50"
          )}
        >
          <p className="text-xs font-medium text-emerald-700 text-center mb-1">Dr</p>
          <Input
            type="number"
            placeholder="0"
            value={debitAmount}
            onChange={(e) => onDebitChange(e.target.value)}
            className={cn(
              "h-8 text-center font-mono text-sm",
              isDebitSelected
                ? "border-emerald-300 bg-emerald-100 focus:ring-emerald-500"
                : "border-slate-200"
            )}
          />
        </div>

        {/* Credit Side (Right) */}
        <div
          className={cn(
            "flex-1 p-2 transition-colors",
            isCreditSelected ? "bg-rose-50" : "bg-white hover:bg-rose-50/50"
          )}
        >
          <p className="text-xs font-medium text-rose-700 text-center mb-1">Cr</p>
          <Input
            type="number"
            placeholder="0"
            value={creditAmount}
            onChange={(e) => onCreditChange(e.target.value)}
            className={cn(
              "h-8 text-center font-mono text-sm",
              isCreditSelected
                ? "border-rose-300 bg-rose-100 focus:ring-rose-500"
                : "border-slate-200"
            )}
          />
        </div>
      </div>
    </div>
  );
}

interface PracticalTestExerciseProps {
  session: PracticalTestSession;
  onUpdateSession: (session: PracticalTestSession | null) => void;
  accountEntries: AccountEntry[];
  onUpdateEntries: (entries: AccountEntry[]) => void;
  aiMarkingResults: AiMarkingResult[];
  isMarking: boolean;
  onSubmitForMarking: () => void;
  onReset: () => void;
  tAccounts: TAccount[];
  onUpdateTAccounts: (accounts: TAccount[]) => void;
  detectedTestType: DetectedTestType | null;
}

function PracticalTestExercise({
  session,
  onUpdateSession,
  accountEntries,
  onUpdateEntries,
  aiMarkingResults,
  isMarking,
  onSubmitForMarking,
  onReset,
  tAccounts,
  onUpdateTAccounts,
  detectedTestType,
}: PracticalTestExerciseProps) {
  // Step-by-step state - Supports multiple entry pairs for General Ledger (T-accounts)
  interface EntryPair {
    id: string;
    debitAccount: string;
    debitAmount: string;
    creditAccount: string;
    creditAmount: string;
  }

  // Simple entry for other input types (Trial Balance, Ledger cards, etc.)
  interface SimpleEntry {
    id: string;
    accountName: string;
    debit: string;
    credit: string;
    description?: string;
  }

  // Cash Book entry structure
  interface CashBookEntry {
    id: string;
    details: string;
    receipts: string; // Cash received (debit)
    payments: string; // Cash paid (credit)
  }

  const createEmptyEntryPair = (): EntryPair => ({
    id: `entry-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    debitAccount: "",
    debitAmount: "",
    creditAccount: "",
    creditAmount: "",
  });

  const createEmptySimpleEntry = (): SimpleEntry => ({
    id: `simple-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    accountName: "",
    debit: "",
    credit: "",
    description: "",
  });

  const createEmptyCashBookEntry = (): CashBookEntry => ({
    id: `cash-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    details: "",
    receipts: "",
    payments: "",
  });

  // Trial Balance entry for pre-adjusted trial balance
  interface TrialBalanceEntry {
    id: string;
    accountName: string;
    correctDebit: number | null;
    correctCredit: number | null;
    userDebit: string;
    userCredit: string;
    hasError: boolean; // Whether this entry was intentionally set with an error
  }

  // Adjustment entry for trial balance adjustments
  interface AdjustmentEntry {
    id: string;
    description: string;
    instruction: string;
    debitAccount: string;
    creditAccount: string;
    amount: number;
    userDebitAccount: string;
    userCreditAccount: string;
    userAmount: string;
    isCompleted: boolean;
    isCorrect: boolean | null;
  }

  // Accounting Equation entry for showing effects on A = L + OE
  interface AccountingEquationEntry {
    id: string;
    debitAccount: string;
    creditAccount: string;
    amount: string;
    assetsEffect: "increase" | "decrease" | "no_change";
    liabilitiesEffect: "increase" | "decrease" | "no_change";
    equityEffect: "increase" | "decrease" | "no_change";
  }

  // State for T-account entries (General Ledger only)
  const [entryPairs, setEntryPairs] = useState<EntryPair[]>([createEmptyEntryPair()]);

  // State for simple entries (Debtors/Creditors Ledger)
  const [simpleEntries, setSimpleEntries] = useState<SimpleEntry[]>([createEmptySimpleEntry()]);

  // State for Accounting Equation entries (reusing CashBookEntry structure for now)
  const [cashBookEntries, setCashBookEntries] = useState<CashBookEntry[]>([createEmptyCashBookEntry()]);
  const [accountingEquationEntries, setAccountingEquationEntries] = useState<AccountingEquationEntry[]>([]);

  // State for Trial Balance entries (pre-populated with intentional errors)
  const [trialBalanceEntries, setTrialBalanceEntries] = useState<TrialBalanceEntry[]>([]);
  const [trialBalanceInitialized, setTrialBalanceInitialized] = useState(false);

  // State for adjustments list
  const [adjustments, setAdjustments] = useState<AdjustmentEntry[]>([]);
  const [adjustmentsInitialized, setAdjustmentsInitialized] = useState(false);
  const [currentAdjustmentIndex, setCurrentAdjustmentIndex] = useState(0);

  const [stepFeedback, setStepFeedback] = useState<{
    isCorrect: boolean;
    message: string;
  } | null>(null);
  const [isCheckingStep, setIsCheckingStep] = useState(false);

  // Initialize trial balance entries with pre-filled values (correctly filled - user makes adjustments)
  useEffect(() => {
    if (session.accountType === "trial_balance" && !trialBalanceInitialized && session.transactions.length > 0) {
      // Create pre-filled entries - all correct (user will need to make adjustments)
      const entries: TrialBalanceEntry[] = session.transactions.map((t) => {
        const isDebit = t.type === "debit";

        return {
          id: t.id,
          accountName: t.description,
          correctDebit: isDebit ? t.amount : null,
          correctCredit: !isDebit ? t.amount : null,
          userDebit: isDebit ? t.amount.toString() : "",
          userCredit: !isDebit ? t.amount.toString() : "",
          hasError: false,
        };
      });

      setTrialBalanceEntries(entries);
      setTrialBalanceInitialized(true);
    }
  }, [session.accountType, session.transactions, trialBalanceInitialized]);

  // Initialize adjustments for trial balance
  useEffect(() => {
    if (session.accountType === "trial_balance" && !adjustmentsInitialized) {
      const defaultAdjustments: AdjustmentEntry[] = [
        {
          id: "adj1",
          description: "Depreciation on Equipment",
          instruction: "Equipment is depreciated at 10% per annum. Record the depreciation expense for one month.",
          debitAccount: "Depreciation Expense",
          creditAccount: "Accumulated Depreciation",
          amount: 208, // 25000 * 10% / 12 = 208.33 rounded
          userDebitAccount: "",
          userCreditAccount: "",
          userAmount: "",
          isCompleted: false,
          isCorrect: null,
        },
        {
          id: "adj2",
          description: "Insurance Expired",
          instruction: "Prepaid insurance of $2,400 covers 12 months. Record the insurance expense for one month.",
          debitAccount: "Insurance Expense",
          creditAccount: "Prepaid Insurance",
          amount: 200, // 2400 / 12 = 200
          userDebitAccount: "",
          userCreditAccount: "",
          userAmount: "",
          isCompleted: false,
          isCorrect: null,
        },
        {
          id: "adj3",
          description: "Accrued Interest",
          instruction: "Interest on the loan of $10,000 at 12% per annum is due but not yet paid. Record one month's interest.",
          debitAccount: "Interest Expense",
          creditAccount: "Accrued Expenses",
          amount: 100, // 10000 * 12% / 12 = 100
          userDebitAccount: "",
          userCreditAccount: "",
          userAmount: "",
          isCompleted: false,
          isCorrect: null,
        },
      ];

      setAdjustments(defaultAdjustments);
      setAdjustmentsInitialized(true);
      setCurrentAdjustmentIndex(0);
    }
  }, [session.accountType, adjustmentsInitialized]);

  const chatMutation = useOpenAIGPTChatMutation();

  // Determine input type based on account type
  const inputType = session.accountType === "general_ledger" ? "t_account"
    : session.accountType === "trial_balance" ? "trial_balance"
    : session.accountType === "accounting_equation" ? "accounting_equation"
    : "ledger_card"; // debtors_ledger & creditors_ledger use ledger card

  const accountTypeLabels: Record<AccountType, string> = {
    general_ledger: "General Ledger",
    debtors_ledger: "Debtors Ledger",
    creditors_ledger: "Creditors Ledger",
    accounting_equation: "Accounting Equation",
    trial_balance: "Trial Balance",
  };

  const accountTypeIcons: Record<AccountType, React.ReactNode> = {
    general_ledger: <Calculator className="size-5" />,
    debtors_ledger: <Users className="size-5" />,
    creditors_ledger: <Building2 className="size-5" />,
    accounting_equation: <PiggyBank className="size-5" />,
    trial_balance: <TrendingUp className="size-5" />,
  };

  // Get current transaction based on step
  const currentTransaction = session.transactions[session.currentStep];
  const progressPercentage = session.totalSteps > 0
    ? Math.round((session.currentStep / session.totalSteps) * 100)
    : 0;

  // Available accounts for selection
  const availableAccounts = session.relevantAccounts || tAccounts.map(t => t.name);

  // Add a new entry pair (for T-accounts / General Ledger)
  const handleAddEntryPair = () => {
    setEntryPairs([...entryPairs, createEmptyEntryPair()]);
  };

  // Remove an entry pair
  const handleRemoveEntryPair = (id: string) => {
    if (entryPairs.length > 1) {
      setEntryPairs(entryPairs.filter(pair => pair.id !== id));
    }
  };

  // Update a specific entry pair
  const handleUpdateEntryPair = (id: string, field: keyof EntryPair, value: string) => {
    setEntryPairs(entryPairs.map(pair =>
      pair.id === id ? { ...pair, [field]: value } : pair
    ));
  };

  // Handlers for Simple Entries (Trial Balance, Ledger Cards)
  const handleAddSimpleEntry = () => {
    setSimpleEntries([...simpleEntries, createEmptySimpleEntry()]);
  };

  const handleRemoveSimpleEntry = (id: string) => {
    if (simpleEntries.length > 1) {
      setSimpleEntries(simpleEntries.filter(entry => entry.id !== id));
    }
  };

  const handleUpdateSimpleEntry = (id: string, field: keyof SimpleEntry, value: string) => {
    setSimpleEntries(simpleEntries.map(entry =>
      entry.id === id ? { ...entry, [field]: value } : entry
    ));
  };

  // Handlers for Cash Book Entries
  const handleAddCashBookEntry = () => {
    setCashBookEntries([...cashBookEntries, createEmptyCashBookEntry()]);
  };

  const handleRemoveCashBookEntry = (id: string) => {
    if (cashBookEntries.length > 1) {
      setCashBookEntries(cashBookEntries.filter(entry => entry.id !== id));
    }
  };

  const handleUpdateCashBookEntry = (id: string, field: keyof CashBookEntry, value: string) => {
    setCashBookEntries(cashBookEntries.map(entry =>
      entry.id === id ? { ...entry, [field]: value } : entry
    ));
  };

  // Handlers for Trial Balance entries
  const handleUpdateTrialBalanceEntry = (id: string, field: "userDebit" | "userCredit", value: string) => {
    setTrialBalanceEntries(trialBalanceEntries.map(entry =>
      entry.id === id ? { ...entry, [field]: value } : entry
    ));
  };

  // Check if step is ready to submit based on input type
  const canSubmitStep = (() => {
    if (inputType === "t_account") {
      // T-account: need at least one complete debit and one credit entry
      return entryPairs.every(pair =>
        (pair.debitAccount && pair.debitAmount) || (pair.creditAccount && pair.creditAmount)
      ) && entryPairs.some(pair => pair.debitAccount && pair.debitAmount)
        && entryPairs.some(pair => pair.creditAccount && pair.creditAmount);
    } else if (inputType === "trial_balance") {
      // Trial balance: always ready since it's pre-populated
      return trialBalanceEntries.length > 0;
    } else if (inputType === "accounting_equation") {
      // Accounting equation: need debit account, credit account, amount, and all effects selected
      const entry = accountingEquationEntries[0];
      return entry && entry.debitAccount && entry.creditAccount && entry.amount;
    } else {
      // Ledger card (debtors/creditors): need description with amount
      // Note: ledger cards use 'description' field, not 'accountName'
      return simpleEntries.some(e => (e.description || e.accountName) && (e.debit || e.credit));
    }
  })();

  // Calculate totals for validation based on input type
  const totalDebits = inputType === "t_account"
    ? entryPairs.reduce((sum, pair) => sum + (parseFloat(pair.debitAmount) || 0), 0)
    : inputType === "accounting_equation"
    ? cashBookEntries.reduce((sum, e) => sum + (parseFloat(e.receipts) || 0), 0)
    : inputType === "trial_balance"
    ? trialBalanceEntries.reduce((sum, e) => sum + (parseFloat(e.userDebit) || 0), 0)
    : simpleEntries.reduce((sum, e) => sum + (parseFloat(e.debit) || 0), 0);

  const totalCredits = inputType === "t_account"
    ? entryPairs.reduce((sum, pair) => sum + (parseFloat(pair.creditAmount) || 0), 0)
    : inputType === "accounting_equation"
    ? cashBookEntries.reduce((sum, e) => sum + (parseFloat(e.payments) || 0), 0)
    : inputType === "trial_balance"
    ? trialBalanceEntries.reduce((sum, e) => sum + (parseFloat(e.userCredit) || 0), 0)
    : simpleEntries.reduce((sum, e) => sum + (parseFloat(e.credit) || 0), 0);

  const isBalanced = totalDebits > 0 && totalCredits > 0 && Math.abs(totalDebits - totalCredits) < 0.01;

  // Handle checking the current step answer
  const handleCheckStep = async () => {
    if (!currentTransaction) return;

    setIsCheckingStep(true);
    setStepFeedback(null);

    // Build prompt based on input type
    let prompt = "";

    if (inputType === "t_account") {
      // T-Account (General Ledger) - Double entry with debit/credit pairs
      const debitEntries = entryPairs
        .filter(pair => pair.debitAccount && pair.debitAmount)
        .map(pair => `${pair.debitAccount}: R${pair.debitAmount}`)
        .join(", ");

      const creditEntries = entryPairs
        .filter(pair => pair.creditAccount && pair.creditAmount)
        .map(pair => `${pair.creditAccount}: R${pair.creditAmount}`)
        .join(", ");

      prompt = `You are an expert accounting teacher checking a student's T-account/General Ledger entry.

Transaction to record:
- Date: ${currentTransaction.date}
- Description: ${currentTransaction.description}
- Amount: R${currentTransaction.amount}
- Transaction type hint: ${currentTransaction.type}

Student's T-Account entries:
- Debit Entries: ${debitEntries || "None"}
- Credit Entries: ${creditEntries || "None"}
- Total Debits: R${totalDebits}
- Total Credits: R${totalCredits}
- Entries are balanced: ${isBalanced ? "Yes" : "No"}

Available accounts: ${availableAccounts.join(", ")}

Check if the student has:
1. Selected the correct T-accounts for all debit and credit entries
2. Ensured total debits equal total credits (double-entry bookkeeping)
3. Used the correct amounts
4. Applied proper accounting principles

Return a JSON response:
{
  "isCorrect": true/false,
  "message": "Detailed feedback explaining why the answer is correct or what needs to be fixed."
}`;
    } else if (inputType === "trial_balance") {
      // Trial Balance - Simple list with debit/credit columns
      const entries = simpleEntries
        .filter(e => e.accountName)
        .map(e => `${e.accountName}: Dr R${e.debit || "0"}, Cr R${e.credit || "0"}`)
        .join("\n");

      prompt = `You are an expert accounting teacher checking a student's Trial Balance entry.

Item to record:
- Description: ${currentTransaction.description}
- Amount: R${currentTransaction.amount}
- Should be: ${currentTransaction.type === "debit" ? "Debit balance" : "Credit balance"}

Student's Trial Balance entries:
${entries || "No entries"}

Total Debits: R${totalDebits}
Total Credits: R${totalCredits}

Check if the student has:
1. Placed the account in the correct column (debit or credit) based on account type
2. Used the correct amount
3. Understands the account's normal balance

Return a JSON response:
{
  "isCorrect": true/false,
  "message": "Detailed feedback explaining why the answer is correct or what needs to be fixed."
}`;
    } else if (inputType === "accounting_equation") {
      // Accounting Equation - Debit/Credit accounts and effect on A = L + OE
      const entry = accountingEquationEntries[0];
      const userEntry = entry ? {
        debitAccount: entry.debitAccount,
        creditAccount: entry.creditAccount,
        amount: entry.amount,
        assetsEffect: entry.assetsEffect,
        liabilitiesEffect: entry.liabilitiesEffect,
        equityEffect: entry.equityEffect,
      } : null;

      prompt = `You are an expert accounting teacher checking a student's understanding of the accounting equation.

Transaction to analyze:
- Date: ${currentTransaction.date}
- Description: ${currentTransaction.description}
- Amount: $${currentTransaction.amount}

Student's Answer:
- Debit Account: ${userEntry?.debitAccount || "Not selected"}
- Credit Account: ${userEntry?.creditAccount || "Not selected"}
- Amount: $${userEntry?.amount || "0"}
- Effect on Assets: ${userEntry?.assetsEffect || "no_change"}
- Effect on Liabilities: ${userEntry?.liabilitiesEffect || "no_change"}
- Effect on Owner's Equity: ${userEntry?.equityEffect || "no_change"}

Available accounts: ${availableAccounts.join(", ")}

Check if the student has correctly:
1. Identified which account should be debited (increases assets/expenses, decreases liabilities/equity)
2. Identified which account should be credited (decreases assets/expenses, increases liabilities/equity)
3. Entered the correct transaction amount
4. Correctly determined the effect on each element of the accounting equation (Assets = Liabilities + Owner's Equity)

Remember:
- Assets increase with debits, decrease with credits
- Liabilities increase with credits, decrease with debits
- Owner's Equity increases with credits (and revenues), decreases with debits (and expenses/drawings)

Return a JSON response:
{
  "isCorrect": true/false,
  "message": "Detailed feedback explaining why the answer is correct or what needs to be fixed, including the correct accounting equation analysis."
}`;
    } else {
      // Ledger Card (Debtors/Creditors Ledger)
      const isDebtorsLedger = session.accountType === "debtors_ledger";
      const entries = simpleEntries
        .filter(e => e.accountName || e.description)
        .map(e => `${e.description || e.accountName}: Dr R${e.debit || "0"}, Cr R${e.credit || "0"}`)
        .join("\n");

      prompt = `You are an expert accounting teacher checking a student's ${isDebtorsLedger ? "Debtors" : "Creditors"} Ledger entry.

Transaction to record:
- Date: ${currentTransaction.date}
- Description: ${currentTransaction.description}
- Amount: R${currentTransaction.amount}
- Type: ${currentTransaction.type}

Student's Ledger entries:
${entries || "No entries"}

${isDebtorsLedger
  ? "For Debtors Ledger: Invoices/Sales increase debtor (Dr), Payments/Credit Notes reduce debtor (Cr)"
  : "For Creditors Ledger: Invoices/Purchases increase creditor (Cr), Payments/Debit Notes reduce creditor (Dr)"}

Check if the student has:
1. Recorded the transaction on the correct side (debit or credit)
2. Used the correct amount
3. Applied proper ${isDebtorsLedger ? "debtors" : "creditors"} ledger principles

Return a JSON response:
{
  "isCorrect": true/false,
  "message": "Detailed feedback explaining why the answer is correct or what needs to be fixed."
}`;
    }

    chatMutation.mutate(
      {
        messages: [
          { role: "system", content: "You are an expert accounting tutor. Provide clear, educational feedback. Always return valid JSON." },
          { role: "user", content: prompt },
        ],
      },
      {
        onSuccess: (data) => {
          try {
            const jsonMatch = data.content.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const result = JSON.parse(jsonMatch[0]) as { isCorrect: boolean; message: string };
              setStepFeedback(result);

              // Build entries array based on input type
              const allEntries: { accountName: string; isDebit: boolean; amount: string }[] = [];

              if (inputType === "t_account") {
                entryPairs.forEach(pair => {
                  if (pair.debitAccount && pair.debitAmount) {
                    allEntries.push({ accountName: pair.debitAccount, isDebit: true, amount: pair.debitAmount });
                  }
                  if (pair.creditAccount && pair.creditAmount) {
                    allEntries.push({ accountName: pair.creditAccount, isDebit: false, amount: pair.creditAmount });
                  }
                });
              } else if (inputType === "accounting_equation") {
                const aeEntry = accountingEquationEntries[0];
                if (aeEntry) {
                  if (aeEntry.debitAccount && aeEntry.amount) {
                    allEntries.push({ accountName: aeEntry.debitAccount, isDebit: true, amount: aeEntry.amount });
                  }
                  if (aeEntry.creditAccount && aeEntry.amount) {
                    allEntries.push({ accountName: aeEntry.creditAccount, isDebit: false, amount: aeEntry.amount });
                  }
                }
              } else {
                simpleEntries.forEach(entry => {
                  if (entry.accountName || entry.description) {
                    const name = entry.description || entry.accountName;
                    if (entry.debit) {
                      allEntries.push({ accountName: name, isDebit: true, amount: entry.debit });
                    }
                    if (entry.credit) {
                      allEntries.push({ accountName: name, isDebit: false, amount: entry.credit });
                    }
                  }
                });
              }

              // Update session with the answer
              const newStepAnswer: StepAnswer = {
                transactionIndex: session.currentStep,
                entries: allEntries,
                isSubmitted: true,
                isCorrect: result.isCorrect,
                feedback: result.message,
              };

              const updatedStepAnswers = [...session.stepAnswers, newStepAnswer];

              onUpdateSession({
                ...session,
                stepAnswers: updatedStepAnswers,
              });
            }
          } catch {
            setStepFeedback({
              isCorrect: false,
              message: "Unable to check your answer. Please try again.",
            });
          }
          setIsCheckingStep(false);
        },
        onError: () => {
          setStepFeedback({
            isCorrect: false,
            message: "Failed to check your answer. Please try again.",
          });
          setIsCheckingStep(false);
        },
      }
    );
  };

  // Handle checking the entire trial balance at once
  const handleCheckTrialBalance = async () => {
    if (trialBalanceEntries.length === 0) return;

    setIsCheckingStep(true);
    setStepFeedback(null);

    // Check each entry against the correct values
    const results: { accountName: string; isCorrect: boolean; userValue: string; correctValue: string; feedback: string }[] = [];
    let allCorrect = true;

    for (const entry of trialBalanceEntries) {
      const userDebit = parseFloat(entry.userDebit) || 0;
      const userCredit = parseFloat(entry.userCredit) || 0;
      const correctDebit = entry.correctDebit || 0;
      const correctCredit = entry.correctCredit || 0;

      const isDebitCorrect = Math.abs(userDebit - correctDebit) < 0.01;
      const isCreditCorrect = Math.abs(userCredit - correctCredit) < 0.01;
      const isCorrect = isDebitCorrect && isCreditCorrect;

      if (!isCorrect) allCorrect = false;

      let feedback = "";
      if (!isCorrect) {
        if (correctDebit > 0 && userCredit > 0) {
          feedback = `${entry.accountName} should be in the Debit column (R${correctDebit.toLocaleString()}), not Credit.`;
        } else if (correctCredit > 0 && userDebit > 0) {
          feedback = `${entry.accountName} should be in the Credit column (R${correctCredit.toLocaleString()}), not Debit.`;
        } else if (userDebit !== correctDebit) {
          feedback = `${entry.accountName} Debit amount should be R${correctDebit.toLocaleString()}.`;
        } else if (userCredit !== correctCredit) {
          feedback = `${entry.accountName} Credit amount should be R${correctCredit.toLocaleString()}.`;
        }
      }

      results.push({
        accountName: entry.accountName,
        isCorrect,
        userValue: userDebit > 0 ? `Dr R${userDebit.toLocaleString()}` : `Cr R${userCredit.toLocaleString()}`,
        correctValue: correctDebit > 0 ? `Dr R${correctDebit.toLocaleString()}` : `Cr R${correctCredit.toLocaleString()}`,
        feedback,
      });
    }

    // Calculate score
    const correctCount = results.filter(r => r.isCorrect).length;
    const score = Math.round((correctCount / results.length) * 100);

    // Build feedback message
    let feedbackMessage = "";
    if (allCorrect) {
      feedbackMessage = `Excellent work! All ${results.length} entries are correct. The trial balance is properly balanced with Total Debits = Total Credits = R${totalDebits.toLocaleString()}.`;
    } else {
      const incorrectEntries = results.filter(r => !r.isCorrect);
      feedbackMessage = `You got ${correctCount} out of ${results.length} entries correct (${score}%).\n\nErrors found:\n`;
      feedbackMessage += incorrectEntries.map(e => `- ${e.feedback}`).join("\n");
      feedbackMessage += `\n\nRemember: Assets, Expenses, and Drawings have Debit balances. Liabilities, Equity/Capital, and Revenue have Credit balances.`;
    }

    setStepFeedback({
      isCorrect: allCorrect,
      message: feedbackMessage,
    });

    // Mark as completed with the step answers
    const stepAnswers: StepAnswer[] = results.map((r, idx) => ({
      transactionIndex: idx,
      entries: [{ accountName: r.accountName, isDebit: r.userValue.startsWith("Dr"), amount: r.userValue.replace(/[^0-9.]/g, "") }],
      isSubmitted: true,
      isCorrect: r.isCorrect,
      feedback: r.feedback || "Correct!",
    }));

    onUpdateSession({
      ...session,
      stepAnswers,
      isCompleted: true,
    });

    setIsCheckingStep(false);
  };

  // Reset all entry states based on input type
  const resetEntryStates = () => {
    if (inputType === "t_account") {
      setEntryPairs([createEmptyEntryPair()]);
    } else if (inputType === "accounting_equation") {
      setAccountingEquationEntries([]);
    } else if (inputType === "trial_balance") {
      // Reset trial balance to initial state with errors
      setTrialBalanceInitialized(false);
    } else {
      setSimpleEntries([createEmptySimpleEntry()]);
    }
  };

  // Move to next step
  const handleNextStep = () => {
    const nextStep = session.currentStep + 1;
    const isCompleted = nextStep >= session.totalSteps;

    // Reset entries based on input type
    resetEntryStates();
    setStepFeedback(null);

    onUpdateSession({
      ...session,
      currentStep: nextStep,
      isCompleted,
    });
  };

  // Retry current step
  const handleRetryStep = () => {
    resetEntryStates();
    setStepFeedback(null);

    // Remove the last step answer
    const updatedStepAnswers = session.stepAnswers.filter(
      (a) => a.transactionIndex !== session.currentStep
    );

    onUpdateSession({
      ...session,
      stepAnswers: updatedStepAnswers,
    });
  };

  // Calculate final score
  const correctAnswers = session.stepAnswers.filter((a) => a.isCorrect).length;
  const totalAnswered = session.stepAnswers.length;
  const finalScore = totalAnswered > 0 ? Math.round((correctAnswers / totalAnswered) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-emerald-100">
            {accountTypeIcons[session.accountType]}
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-800">
              {accountTypeLabels[session.accountType]}
            </h2>
            <p className="text-slate-600">{session.scenario}</p>
          </div>
        </div>
        <Button variant="outline" onClick={onReset}>
          <X className="size-4 mr-2" />
          Exit
        </Button>
      </div>

      {/* Progress Bar - Only for step-by-step tests (not Trial Balance) */}
      {inputType !== "trial_balance" && (
        <Card className="border-2 border-violet-200">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-violet-700">
                Step {session.currentStep + 1} of {session.totalSteps}
              </span>
              <span className="text-sm font-medium text-violet-700">
                {progressPercentage}% Complete
              </span>
            </div>
            <Progress value={progressPercentage} className="h-3 bg-violet-100" />
            <div className="flex justify-between mt-2">
              <span className="text-xs text-slate-500">
                {correctAnswers} correct answers so far
              </span>
              <span className="text-xs text-slate-500">
                {session.totalSteps - session.currentStep} remaining
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Trial Balance with Adjustments */}
      {inputType === "trial_balance" && !session.isCompleted && (
        <div className="space-y-6">
          {/* Pre-Adjusted Trial Balance (Read-only reference) */}
          <Card className="border-2 border-slate-300 shadow-lg">
            <CardHeader className="bg-gradient-to-r from-slate-50 to-slate-100">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-slate-700">
                  <TrendingUp className="size-5" />
                  Pre-Adjusted Trial Balance
                </CardTitle>
                <Badge className="bg-slate-100 text-slate-700 font-mono">
                  As at 31 January 2024
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              {/* Pre-Adjusted Trial Balance Table (Read-only) */}
              <div className="border-2 border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full">
                  <thead className="bg-gradient-to-r from-slate-100 to-slate-200">
                    <tr>
                      <th className="text-left p-3 text-sm font-bold text-slate-800">Account Name</th>
                      <th className="text-center p-3 text-sm font-bold text-emerald-700 w-32 border-l border-slate-200">Debit ($)</th>
                      <th className="text-center p-3 text-sm font-bold text-rose-700 w-32 border-l border-slate-200">Credit ($)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trialBalanceEntries.map((entry, index) => (
                      <tr key={entry.id} className={cn(
                        "border-t border-slate-200",
                        index % 2 === 0 ? "bg-white" : "bg-slate-50"
                      )}>
                        <td className="p-3">
                          <span className="font-medium text-slate-700">{entry.accountName}</span>
                        </td>
                        <td className="p-3 text-center font-mono border-l border-slate-200">
                          {entry.userDebit ? `$${parseFloat(entry.userDebit).toLocaleString()}` : "—"}
                        </td>
                        <td className="p-3 text-center font-mono border-l border-slate-200">
                          {entry.userCredit ? `$${parseFloat(entry.userCredit).toLocaleString()}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gradient-to-r from-slate-100 to-slate-200 border-t-2 border-slate-300">
                    <tr>
                      <td className="p-3 font-bold text-slate-800">TOTALS</td>
                      <td className="p-3 text-center font-bold font-mono text-emerald-700 border-l border-slate-300">
                        ${totalDebits.toLocaleString()}
                      </td>
                      <td className="p-3 text-center font-bold font-mono text-rose-700 border-l border-slate-300">
                        ${totalCredits.toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Adjustments List */}
          <Card className="border-2 border-rose-300 shadow-lg">
            <CardHeader className="bg-gradient-to-r from-rose-50 to-pink-50">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-rose-700">
                  <ClipboardList className="size-5" />
                  Adjustments to Record
                </CardTitle>
                <Badge className="bg-rose-100 text-rose-700">
                  {adjustments.filter(a => a.isCompleted).length} / {adjustments.length} Complete
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <Alert className="mb-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200">
                <Lightbulb className="size-4 text-blue-600" />
                <AlertTitle className="text-blue-800">Year-End Adjustments</AlertTitle>
                <AlertDescription className="text-blue-700">
                  For each adjustment below, record the journal entry by selecting which account to debit, which to credit, and entering the correct amount.
                </AlertDescription>
              </Alert>

              {/* Adjustments */}
              <div className="space-y-4">
                {adjustments.map((adj, index) => (
                  <div
                    key={adj.id}
                    className={cn(
                      "p-4 rounded-xl border-2 transition-all",
                      adj.isCompleted && adj.isCorrect
                        ? "bg-emerald-50 border-emerald-300"
                        : adj.isCompleted && !adj.isCorrect
                        ? "bg-rose-50 border-rose-300"
                        : currentAdjustmentIndex === index
                        ? "bg-violet-50 border-violet-300"
                        : "bg-white border-slate-200"
                    )}
                  >
                    <div className="flex items-start gap-4">
                      <div className={cn(
                        "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0",
                        adj.isCompleted && adj.isCorrect
                          ? "bg-emerald-500 text-white"
                          : adj.isCompleted && !adj.isCorrect
                          ? "bg-rose-500 text-white"
                          : "bg-slate-200 text-slate-700"
                      )}>
                        {adj.isCompleted && adj.isCorrect ? (
                          <CheckCircle2 className="size-5" />
                        ) : adj.isCompleted && !adj.isCorrect ? (
                          <XCircle className="size-5" />
                        ) : (
                          <span className="font-semibold">{index + 1}</span>
                        )}
                      </div>

                      <div className="flex-1">
                        <h4 className="font-semibold text-slate-800 mb-1">{adj.description}</h4>
                        <p className="text-sm text-slate-600 mb-4">{adj.instruction}</p>

                        {!adj.isCompleted && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                              <label className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-1 block">
                                Debit Account
                              </label>
                              <select
                                value={adj.userDebitAccount}
                                onChange={(e) => {
                                  const updated = adjustments.map(a =>
                                    a.id === adj.id ? { ...a, userDebitAccount: e.target.value } : a
                                  );
                                  setAdjustments(updated);
                                }}
                                className="w-full h-10 px-3 rounded-md border-2 border-emerald-200 bg-emerald-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                <option value="">Select account...</option>
                                {session.relevantAccounts?.map((acc) => (
                                  <option key={acc} value={acc}>{acc}</option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-1 block">
                                Credit Account
                              </label>
                              <select
                                value={adj.userCreditAccount}
                                onChange={(e) => {
                                  const updated = adjustments.map(a =>
                                    a.id === adj.id ? { ...a, userCreditAccount: e.target.value } : a
                                  );
                                  setAdjustments(updated);
                                }}
                                className="w-full h-10 px-3 rounded-md border-2 border-rose-200 bg-rose-50 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                              >
                                <option value="">Select account...</option>
                                {session.relevantAccounts?.map((acc) => (
                                  <option key={acc} value={acc}>{acc}</option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1 block">
                                Amount ($)
                              </label>
                              <Input
                                type="number"
                                placeholder="0"
                                value={adj.userAmount}
                                onChange={(e) => {
                                  const updated = adjustments.map(a =>
                                    a.id === adj.id ? { ...a, userAmount: e.target.value } : a
                                  );
                                  setAdjustments(updated);
                                }}
                                className="h-10 border-2 border-slate-200 font-mono"
                              />
                            </div>
                          </div>
                        )}

                        {adj.isCompleted && (
                          <div className={cn(
                            "p-3 rounded-lg",
                            adj.isCorrect ? "bg-emerald-100" : "bg-rose-100"
                          )}>
                            <p className={cn(
                              "text-sm font-medium",
                              adj.isCorrect ? "text-emerald-700" : "text-rose-700"
                            )}>
                              {adj.isCorrect ? (
                                <>Correct! Dr {adj.debitAccount} / Cr {adj.creditAccount} - ${adj.amount.toLocaleString()}</>
                              ) : (
                                <>Your answer: Dr {adj.userDebitAccount || "—"} / Cr {adj.userCreditAccount || "—"} - ${adj.userAmount || "0"}
                                  <br />Correct: Dr {adj.debitAccount} / Cr {adj.creditAccount} - ${adj.amount.toLocaleString()}</>
                              )}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Check Adjustments Button */}
              {!adjustments.every(a => a.isCompleted) && (
                <div className="flex justify-center mt-6">
                  <Button
                    size="lg"
                    onClick={() => {
                      // Check all adjustments
                      const checked = adjustments.map(adj => {
                        const isDebitCorrect = adj.userDebitAccount.toLowerCase() === adj.debitAccount.toLowerCase();
                        const isCreditCorrect = adj.userCreditAccount.toLowerCase() === adj.creditAccount.toLowerCase();
                        const isAmountCorrect = Math.abs(parseFloat(adj.userAmount || "0") - adj.amount) < 1;
                        const isCorrect = isDebitCorrect && isCreditCorrect && isAmountCorrect;

                        return {
                          ...adj,
                          isCompleted: true,
                          isCorrect,
                        };
                      });
                      setAdjustments(checked);

                      // Calculate score
                      const correctCount = checked.filter(a => a.isCorrect).length;
                      const score = Math.round((correctCount / checked.length) * 100);

                      setStepFeedback({
                        isCorrect: correctCount === checked.length,
                        message: correctCount === checked.length
                          ? `Excellent! You correctly recorded all ${checked.length} adjustments.`
                          : `You got ${correctCount} out of ${checked.length} adjustments correct (${score}%).`,
                      });

                      onUpdateSession({
                        ...session,
                        isCompleted: true,
                      });
                    }}
                    disabled={adjustments.some(a => !a.userDebitAccount || !a.userCreditAccount || !a.userAmount)}
                    className="bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-700 hover:to-pink-700"
                  >
                    <CheckCircle2 className="size-5 mr-2" />
                    Check All Adjustments
                  </Button>
                </div>
              )}

              {/* Results and Navigation */}
              {stepFeedback && (
                <div className="mt-6 space-y-4">
                  <div
                    className={cn(
                      "p-4 rounded-xl border-2",
                      stepFeedback.isCorrect
                        ? "bg-emerald-50 border-emerald-300"
                        : "bg-rose-50 border-rose-300"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      {stepFeedback.isCorrect ? (
                        <CheckCircle2 className="size-6 text-emerald-600 flex-shrink-0" />
                      ) : (
                        <AlertCircle className="size-6 text-rose-600 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <h4 className={cn(
                          "font-semibold text-lg",
                          stepFeedback.isCorrect ? "text-emerald-700" : "text-rose-700"
                        )}>
                          {stepFeedback.isCorrect ? "All Correct!" : "Results"}
                        </h4>
                        <p className="text-slate-700">{stepFeedback.message}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-center gap-3">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setStepFeedback(null);
                        setAdjustmentsInitialized(false);
                        setTrialBalanceInitialized(false);
                        onUpdateSession({
                          ...session,
                          isCompleted: false,
                        });
                      }}
                      className="border-amber-300 text-amber-700 hover:bg-amber-50"
                    >
                      <RefreshCw className="size-4 mr-2" />
                      Try Again
                    </Button>
                    <Button
                      onClick={onReset}
                      className="bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700"
                    >
                      <Sparkles className="size-4 mr-2" />
                      Try Another Exercise
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Current Transaction - Step by Step (for non-Trial Balance tests) */}
      {inputType !== "trial_balance" && !session.isCompleted && currentTransaction && (
        <Card className="border-2 border-emerald-300 shadow-lg">
          <CardHeader className="bg-gradient-to-r from-emerald-50 to-teal-50">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-emerald-700">
                <FileText className="size-5" />
                Transaction {session.currentStep + 1}
              </CardTitle>
              <Badge className="bg-emerald-100 text-emerald-700 font-mono">
                {session.currencySymbol}{currentTransaction.amount.toLocaleString()}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-6">
            {/* Transaction Details */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 mb-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Date</p>
                  <p className="text-lg font-semibold text-slate-800">{currentTransaction.date}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Amount</p>
                  <p className="text-lg font-semibold text-slate-800">{session.currencySymbol}{currentTransaction.amount.toLocaleString()}</p>
                </div>
              </div>
              <div className="mt-4">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Description</p>
                <p className="text-lg text-slate-700">{currentTransaction.description}</p>
              </div>
            </div>

            {/* Answer Input Section - Different UI based on input type */}
            {!stepFeedback && (
              <>
                {/* T-Account Input (General Ledger only) */}
                {inputType === "t_account" && (
                  <>
                    <Alert className="mb-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200">
                      <Lightbulb className="size-4 text-blue-600" />
                      <AlertTitle className="text-blue-800">T-Account Entry</AlertTitle>
                      <AlertDescription className="text-blue-700">
                        Enter your journal entry using T-accounts. Select the accounts to debit and credit, then enter the amounts.
                        Total debits must equal total credits (double-entry bookkeeping).
                      </AlertDescription>
                    </Alert>

                    {/* Entry Pairs - Each pair has a debit and credit entry */}
                    <div className="space-y-4 mb-6">
                      {entryPairs.map((pair, index) => (
                        <div key={pair.id} className="p-4 rounded-xl border-2 border-slate-200 bg-white">
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="text-sm font-semibold text-slate-600">
                              Entry {index + 1}
                            </h4>
                            {entryPairs.length > 1 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRemoveEntryPair(pair.id)}
                                className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 h-7 px-2"
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Debit Entry */}
                            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                              <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-2">
                                Debit (Dr)
                              </p>
                              <div className="space-y-2">
                                <select
                                  value={pair.debitAccount}
                                  onChange={(e) => handleUpdateEntryPair(pair.id, "debitAccount", e.target.value)}
                                  className="w-full h-9 px-3 rounded-md border border-emerald-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                  <option value="">Select account...</option>
                                  {availableAccounts.map((acc) => (
                                    <option key={acc} value={acc}>{acc}</option>
                                  ))}
                                </select>
                                <Input
                                  type="number"
                                  placeholder="Amount"
                                  value={pair.debitAmount}
                                  onChange={(e) => handleUpdateEntryPair(pair.id, "debitAmount", e.target.value)}
                                  className="h-9 border-emerald-300 focus:ring-emerald-500"
                                />
                              </div>
                            </div>

                            {/* Credit Entry */}
                            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200">
                              <p className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-2">
                                Credit (Cr)
                              </p>
                              <div className="space-y-2">
                                <select
                                  value={pair.creditAccount}
                                  onChange={(e) => handleUpdateEntryPair(pair.id, "creditAccount", e.target.value)}
                                  className="w-full h-9 px-3 rounded-md border border-rose-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                                >
                                  <option value="">Select account...</option>
                                  {availableAccounts.map((acc) => (
                                    <option key={acc} value={acc}>{acc}</option>
                                  ))}
                                </select>
                                <Input
                                  type="number"
                                  placeholder="Amount"
                                  value={pair.creditAmount}
                                  onChange={(e) => handleUpdateEntryPair(pair.id, "creditAmount", e.target.value)}
                                  className="h-9 border-rose-300 focus:ring-rose-500"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* Add Entry Pair Button */}
                      <Button
                        variant="outline"
                        onClick={handleAddEntryPair}
                        className="w-full border-dashed border-2 border-slate-300 hover:border-violet-400 hover:bg-violet-50 text-slate-600 hover:text-violet-700"
                      >
                        <Plus className="size-4 mr-2" />
                        Add Another Entry Pair
                      </Button>
                    </div>

                    {/* Totals Summary for T-Account */}
                    <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 mb-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-slate-700">Entry Summary</p>
                          <p className="text-xs text-slate-500 mt-1">
                            {entryPairs.length} entry pair{entryPairs.length !== 1 ? "s" : ""}
                          </p>
                        </div>
                        <div className="flex gap-6">
                          <div className="text-right">
                            <p className="text-xs text-emerald-600 font-medium">Total Debits</p>
                            <p className="text-lg font-bold text-emerald-700 font-mono">
                              {session.currencySymbol}{totalDebits.toLocaleString()}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-rose-600 font-medium">Total Credits</p>
                            <p className="text-lg font-bold text-rose-700 font-mono">
                              {session.currencySymbol}{totalCredits.toLocaleString()}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Balance indicator */}
                      {(totalDebits > 0 || totalCredits > 0) && (
                        <div className={cn(
                          "mt-3 p-2 rounded-lg text-center text-sm font-medium",
                          isBalanced
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-700"
                        )}>
                          {isBalanced ? (
                            <span className="flex items-center justify-center gap-2">
                              <CheckCircle2 className="size-4" />
                              Entries are balanced
                            </span>
                          ) : (
                            <span className="flex items-center justify-center gap-2">
                              <AlertCircle className="size-4" />
                              Entries are not balanced (difference: {session.currencySymbol}{Math.abs(totalDebits - totalCredits).toLocaleString()})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* Accounting Equation Input */}
                {inputType === "accounting_equation" && (
                  <>
                    <Alert className="mb-6 bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200">
                      <PiggyBank className="size-4 text-amber-600" />
                      <AlertTitle className="text-amber-800">Accounting Equation Analysis</AlertTitle>
                      <AlertDescription className="text-amber-700">
                        For this transaction, identify which account is debited, which is credited, and what effect each has on the Accounting Equation: <span className="font-semibold">Assets = Liabilities + Owner's Equity</span>
                      </AlertDescription>
                    </Alert>

                    {/* Accounting Equation Reference */}
                    <div className="p-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 mb-6">
                      <h4 className="font-semibold text-blue-800 mb-3">Accounting Equation Reference</h4>
                      <div className="grid grid-cols-3 gap-4 text-center">
                        <div className="p-3 bg-white rounded-lg border border-blue-200">
                          <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Assets</p>
                          <p className="text-sm text-blue-700">Increase = Debit</p>
                          <p className="text-sm text-blue-700">Decrease = Credit</p>
                        </div>
                        <div className="p-3 bg-white rounded-lg border border-blue-200">
                          <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Liabilities</p>
                          <p className="text-sm text-blue-700">Increase = Credit</p>
                          <p className="text-sm text-blue-700">Decrease = Debit</p>
                        </div>
                        <div className="p-3 bg-white rounded-lg border border-blue-200">
                          <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Owner's Equity</p>
                          <p className="text-sm text-blue-700">Increase = Credit</p>
                          <p className="text-sm text-blue-700">Decrease = Debit</p>
                        </div>
                      </div>
                      <p className="text-xs text-blue-600 mt-3 text-center">
                        Revenue increases equity (Credit) • Expenses decrease equity (Debit)
                      </p>
                    </div>

                    {/* User Entry Form */}
                    <div className="space-y-4 mb-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="text-sm font-semibold text-emerald-700 uppercase tracking-wider mb-2 block">
                            Debit Account
                          </label>
                          <select
                            value={accountingEquationEntries[0]?.debitAccount || ""}
                            onChange={(e) => {
                              const updated = [...accountingEquationEntries];
                              if (updated.length === 0) {
                                updated.push({
                                  id: "aeq-1",
                                  debitAccount: e.target.value,
                                  creditAccount: "",
                                  amount: "",
                                  assetsEffect: "no_change",
                                  liabilitiesEffect: "no_change",
                                  equityEffect: "no_change",
                                });
                              } else {
                                updated[0] = { ...updated[0], debitAccount: e.target.value };
                              }
                              setAccountingEquationEntries(updated);
                            }}
                            className="w-full h-10 px-3 rounded-md border-2 border-emerald-200 bg-emerald-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          >
                            <option value="">Select account to debit...</option>
                            {session.relevantAccounts?.map((acc) => (
                              <option key={acc} value={acc}>{acc}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-sm font-semibold text-rose-700 uppercase tracking-wider mb-2 block">
                            Credit Account
                          </label>
                          <select
                            value={accountingEquationEntries[0]?.creditAccount || ""}
                            onChange={(e) => {
                              const updated = [...accountingEquationEntries];
                              if (updated.length === 0) {
                                updated.push({
                                  id: "aeq-1",
                                  debitAccount: "",
                                  creditAccount: e.target.value,
                                  amount: "",
                                  assetsEffect: "no_change",
                                  liabilitiesEffect: "no_change",
                                  equityEffect: "no_change",
                                });
                              } else {
                                updated[0] = { ...updated[0], creditAccount: e.target.value };
                              }
                              setAccountingEquationEntries(updated);
                            }}
                            className="w-full h-10 px-3 rounded-md border-2 border-rose-200 bg-rose-50 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                          >
                            <option value="">Select account to credit...</option>
                            {session.relevantAccounts?.map((acc) => (
                              <option key={acc} value={acc}>{acc}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider mb-2 block">
                          Amount ($)
                        </label>
                        <Input
                          type="number"
                          placeholder="Enter the transaction amount"
                          value={accountingEquationEntries[0]?.amount || ""}
                          onChange={(e) => {
                            const updated = [...accountingEquationEntries];
                            if (updated.length === 0) {
                              updated.push({
                                id: "aeq-1",
                                debitAccount: "",
                                creditAccount: "",
                                amount: e.target.value,
                                assetsEffect: "no_change",
                                liabilitiesEffect: "no_change",
                                equityEffect: "no_change",
                              });
                            } else {
                              updated[0] = { ...updated[0], amount: e.target.value };
                            }
                            setAccountingEquationEntries(updated);
                          }}
                          className="h-10 border-2 border-slate-200 font-mono"
                        />
                      </div>

                      {/* Effect on Accounting Equation */}
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <h5 className="font-semibold text-slate-700 mb-4">Effect on Accounting Equation</h5>
                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2 block">
                              Assets
                            </label>
                            <select
                              value={accountingEquationEntries[0]?.assetsEffect || "no_change"}
                              onChange={(e) => {
                                const updated = [...accountingEquationEntries];
                                if (updated.length === 0) {
                                  updated.push({
                                    id: "aeq-1",
                                    debitAccount: "",
                                    creditAccount: "",
                                    amount: "",
                                    assetsEffect: e.target.value as "increase" | "decrease" | "no_change",
                                    liabilitiesEffect: "no_change",
                                    equityEffect: "no_change",
                                  });
                                } else {
                                  updated[0] = { ...updated[0], assetsEffect: e.target.value as "increase" | "decrease" | "no_change" };
                                }
                                setAccountingEquationEntries(updated);
                              }}
                              className="w-full h-10 px-3 rounded-md border-2 border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="no_change">No Change</option>
                              <option value="increase">Increase ↑</option>
                              <option value="decrease">Decrease ↓</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2 block">
                              Liabilities
                            </label>
                            <select
                              value={accountingEquationEntries[0]?.liabilitiesEffect || "no_change"}
                              onChange={(e) => {
                                const updated = [...accountingEquationEntries];
                                if (updated.length === 0) {
                                  updated.push({
                                    id: "aeq-1",
                                    debitAccount: "",
                                    creditAccount: "",
                                    amount: "",
                                    assetsEffect: "no_change",
                                    liabilitiesEffect: e.target.value as "increase" | "decrease" | "no_change",
                                    equityEffect: "no_change",
                                  });
                                } else {
                                  updated[0] = { ...updated[0], liabilitiesEffect: e.target.value as "increase" | "decrease" | "no_change" };
                                }
                                setAccountingEquationEntries(updated);
                              }}
                              className="w-full h-10 px-3 rounded-md border-2 border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="no_change">No Change</option>
                              <option value="increase">Increase ↑</option>
                              <option value="decrease">Decrease ↓</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2 block">
                              Owner's Equity
                            </label>
                            <select
                              value={accountingEquationEntries[0]?.equityEffect || "no_change"}
                              onChange={(e) => {
                                const updated = [...accountingEquationEntries];
                                if (updated.length === 0) {
                                  updated.push({
                                    id: "aeq-1",
                                    debitAccount: "",
                                    creditAccount: "",
                                    amount: "",
                                    assetsEffect: "no_change",
                                    liabilitiesEffect: "no_change",
                                    equityEffect: e.target.value as "increase" | "decrease" | "no_change",
                                  });
                                } else {
                                  updated[0] = { ...updated[0], equityEffect: e.target.value as "increase" | "decrease" | "no_change" };
                                }
                                setAccountingEquationEntries(updated);
                              }}
                              className="w-full h-10 px-3 rounded-md border-2 border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="no_change">No Change</option>
                              <option value="increase">Increase ↑</option>
                              <option value="decrease">Decrease ↓</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Ledger Card Input (Debtors/Creditors Ledger) - User enters amount and selects Debit or Credit */}
                {inputType === "ledger_card" && (
                  <>
                    <Alert className="mb-6 bg-gradient-to-r from-cyan-50 to-blue-50 border-cyan-200">
                      {session.accountType === "debtors_ledger" ? (
                        <Users className="size-4 text-cyan-600" />
                      ) : (
                        <Building2 className="size-4 text-violet-600" />
                      )}
                      <AlertTitle className={session.accountType === "debtors_ledger" ? "text-cyan-800" : "text-violet-800"}>
                        {session.accountType === "debtors_ledger" ? "Debtors Ledger Entry" : "Creditors Ledger Entry"}
                      </AlertTitle>
                      <AlertDescription className={session.accountType === "debtors_ledger" ? "text-cyan-700" : "text-violet-700"}>
                        {session.accountType === "debtors_ledger"
                          ? "Enter the amount and select whether this is a Debit (increases debtor) or Credit (decreases debtor)."
                          : "Enter the amount and select whether this is a Debit (decreases creditor) or Credit (increases creditor)."}
                      </AlertDescription>
                    </Alert>

                    {/* Amount Entry + Debit/Credit Selection */}
                    <div className="p-6 rounded-xl border-2 border-slate-200 bg-white mb-6">
                      <div className="text-center mb-6">
                        <p className="text-lg font-semibold text-slate-700 mb-2">
                          Record this transaction:
                        </p>
                        <p className="text-sm text-slate-500">
                          Expected amount: <span className="font-bold text-slate-700">{session.currencySymbol}{currentTransaction.amount.toLocaleString()}</span>
                        </p>
                      </div>

                      {/* Amount Input Field */}
                      <div className="mb-6">
                        <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider mb-2 block text-center">
                          Enter Amount ({session.currencySymbol})
                        </label>
                        <Input
                          type="number"
                          placeholder="Enter the amount"
                          value={simpleEntries[0]?.accountName || ""}
                          onChange={(e) => {
                            const entry = simpleEntries[0];
                            if (entry) {
                              // Store the amount temporarily in accountName field
                              // When user selects Dr/Cr, it will be moved to the correct field
                              setSimpleEntries([{
                                ...entry,
                                accountName: e.target.value,
                                // If already selected a side, update that side too
                                debit: entry.debit ? e.target.value : "",
                                credit: entry.credit ? e.target.value : "",
                              }]);
                            }
                          }}
                          className="h-12 text-center text-lg font-mono border-2 border-slate-300 focus:border-violet-500 max-w-xs mx-auto block"
                        />
                      </div>

                      {/* Debit/Credit Toggle Buttons */}
                      <p className="text-sm font-semibold text-slate-600 text-center mb-3">
                        Is this a Debit or Credit?
                      </p>
                      <div className="grid grid-cols-2 gap-4">
                        <button
                          type="button"
                          onClick={() => {
                            const entry = simpleEntries[0];
                            if (entry) {
                              // Get the amount from the input field
                              const amount = entry.accountName || "";
                              // Set as debit, clear credit
                              setSimpleEntries([{
                                ...entry,
                                debit: amount,
                                credit: "",
                                description: currentTransaction.description,
                              }]);
                            }
                          }}
                          className={cn(
                            "p-6 rounded-xl border-2 transition-all cursor-pointer",
                            simpleEntries[0]?.debit && !simpleEntries[0]?.credit
                              ? "border-emerald-500 bg-emerald-50 shadow-lg ring-2 ring-emerald-500"
                              : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/50"
                          )}
                        >
                          <div className="flex flex-col items-center gap-3">
                            <div className={cn(
                              "w-16 h-16 rounded-full flex items-center justify-center",
                              simpleEntries[0]?.debit && !simpleEntries[0]?.credit
                                ? "bg-emerald-500 text-white"
                                : "bg-emerald-100 text-emerald-600"
                            )}>
                              <span className="text-2xl font-bold">Dr</span>
                            </div>
                            <div className="text-center">
                              <p className="font-bold text-lg text-emerald-700">DEBIT</p>
                              <p className="text-sm text-slate-500 mt-1">
                                {session.accountType === "debtors_ledger"
                                  ? "Increases the debtor"
                                  : "Decreases the creditor"}
                              </p>
                              <p className="text-xs text-slate-400 mt-1">
                                {session.accountType === "debtors_ledger"
                                  ? "(Sales, Invoices)"
                                  : "(Payments, Debit Notes)"}
                              </p>
                            </div>
                            {simpleEntries[0]?.debit && !simpleEntries[0]?.credit && (
                              <div className="flex items-center gap-2 text-emerald-600">
                                <CheckCircle2 className="size-5" />
                                <span className="font-medium">Selected</span>
                              </div>
                            )}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const entry = simpleEntries[0];
                            if (entry) {
                              // Get the amount from the input field
                              const amount = entry.accountName || "";
                              // Set as credit, clear debit
                              setSimpleEntries([{
                                ...entry,
                                credit: amount,
                                debit: "",
                                description: currentTransaction.description,
                              }]);
                            }
                          }}
                          className={cn(
                            "p-6 rounded-xl border-2 transition-all cursor-pointer",
                            simpleEntries[0]?.credit && !simpleEntries[0]?.debit
                              ? "border-rose-500 bg-rose-50 shadow-lg ring-2 ring-rose-500"
                              : "border-slate-200 bg-white hover:border-rose-300 hover:bg-rose-50/50"
                          )}
                        >
                          <div className="flex flex-col items-center gap-3">
                            <div className={cn(
                              "w-16 h-16 rounded-full flex items-center justify-center",
                              simpleEntries[0]?.credit && !simpleEntries[0]?.debit
                                ? "bg-rose-500 text-white"
                                : "bg-rose-100 text-rose-600"
                            )}>
                              <span className="text-2xl font-bold">Cr</span>
                            </div>
                            <div className="text-center">
                              <p className="font-bold text-lg text-rose-700">CREDIT</p>
                              <p className="text-sm text-slate-500 mt-1">
                                {session.accountType === "debtors_ledger"
                                  ? "Decreases the debtor"
                                  : "Increases the creditor"}
                              </p>
                              <p className="text-xs text-slate-400 mt-1">
                                {session.accountType === "debtors_ledger"
                                  ? "(Payments, Credit Notes)"
                                  : "(Purchases, Invoices)"}
                              </p>
                            </div>
                            {simpleEntries[0]?.credit && !simpleEntries[0]?.debit && (
                              <div className="flex items-center gap-2 text-rose-600">
                                <CheckCircle2 className="size-5" />
                                <span className="font-medium">Selected</span>
                              </div>
                            )}
                          </div>
                        </button>
                      </div>

                      {/* Selection Summary */}
                      {(simpleEntries[0]?.debit || simpleEntries[0]?.credit) && (
                        <div className={cn(
                          "mt-6 p-4 rounded-lg text-center",
                          simpleEntries[0]?.debit
                            ? "bg-emerald-100 border border-emerald-200"
                            : "bg-rose-100 border border-rose-200"
                        )}>
                          <p className={cn(
                            "font-medium",
                            simpleEntries[0]?.debit ? "text-emerald-700" : "text-rose-700"
                          )}>
                            You selected: <span className="font-bold">
                              {simpleEntries[0]?.debit ? "DEBIT" : "CREDIT"}
                            </span> {session.currencySymbol}{parseFloat(simpleEntries[0]?.debit || simpleEntries[0]?.credit || "0").toLocaleString()}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Quick Reference Guide */}
                    <div className={cn(
                      "p-4 rounded-xl border mb-6",
                      session.accountType === "debtors_ledger"
                        ? "bg-cyan-50/50 border-cyan-200"
                        : "bg-violet-50/50 border-violet-200"
                    )}>
                      <h4 className={cn(
                        "font-semibold mb-3 flex items-center gap-2",
                        session.accountType === "debtors_ledger" ? "text-cyan-700" : "text-violet-700"
                      )}>
                        <Lightbulb className="size-4" />
                        Quick Reference
                      </h4>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="font-medium text-emerald-700 mb-1">Record as DEBIT when:</p>
                          <ul className="text-slate-600 space-y-1">
                            {session.accountType === "debtors_ledger" ? (
                              <>
                                <li>• Invoice issued to customer</li>
                                <li>• Goods sold on credit</li>
                                <li>• Services rendered on account</li>
                              </>
                            ) : (
                              <>
                                <li>• Payment made to supplier</li>
                                <li>• Debit note issued</li>
                                <li>• Returns to supplier</li>
                              </>
                            )}
                          </ul>
                        </div>
                        <div>
                          <p className="font-medium text-rose-700 mb-1">Record as CREDIT when:</p>
                          <ul className="text-slate-600 space-y-1">
                            {session.accountType === "debtors_ledger" ? (
                              <>
                                <li>• Payment received from customer</li>
                                <li>• Credit note issued</li>
                                <li>• Returns from customer</li>
                              </>
                            ) : (
                              <>
                                <li>• Invoice received from supplier</li>
                                <li>• Goods purchased on credit</li>
                                <li>• Services received on account</li>
                              </>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Submit Step Button */}
                <div className="flex justify-center mt-6">
                  <Button
                    size="lg"
                    onClick={handleCheckStep}
                    disabled={!canSubmitStep || isCheckingStep}
                    className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
                  >
                    {isCheckingStep ? (
                      <>
                        <Loader2 className="size-5 mr-2 animate-spin" />
                        Checking Answer...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="size-5 mr-2" />
                        Check My Answer
                      </>
                    )}
                  </Button>
                </div>
              </>
            )}

            {/* Feedback Section */}
            {stepFeedback && (
              <div className="space-y-4">
                <div
                  className={cn(
                    "p-4 rounded-xl border-2",
                    stepFeedback.isCorrect
                      ? "bg-emerald-50 border-emerald-300"
                      : "bg-rose-50 border-rose-300"
                  )}
                >
                  <div className="flex items-start gap-3">
                    {stepFeedback.isCorrect ? (
                      <CheckCircle2 className="size-6 text-emerald-600 flex-shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="size-6 text-rose-600 flex-shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <h4 className={cn(
                        "font-semibold text-lg mb-2",
                        stepFeedback.isCorrect ? "text-emerald-700" : "text-rose-700"
                      )}>
                        {stepFeedback.isCorrect ? "Correct!" : "Not Quite Right"}
                      </h4>
                      <p className="text-slate-700">{stepFeedback.message}</p>
                    </div>
                  </div>
                </div>

                {/* Your Answer Summary */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <h5 className="font-medium text-slate-700 mb-3">Your Answer:</h5>
                  <div className="space-y-2">
                    {entryPairs.map((pair, idx) => (
                      <div key={pair.id} className="flex flex-wrap gap-4 py-2 border-b border-slate-200 last:border-0">
                        <span className="text-xs text-slate-400 w-full">Entry {idx + 1}:</span>
                        {pair.debitAccount && pair.debitAmount && (
                          <div className="flex items-center gap-2">
                            <Badge className="bg-emerald-100 text-emerald-700">Dr</Badge>
                            <span>{pair.debitAccount}</span>
                            <span className="font-mono font-semibold">{session.currencySymbol}{parseFloat(pair.debitAmount || "0").toLocaleString()}</span>
                          </div>
                        )}
                        {pair.creditAccount && pair.creditAmount && (
                          <div className="flex items-center gap-2">
                            <Badge className="bg-rose-100 text-rose-700">Cr</Badge>
                            <span>{pair.creditAccount}</span>
                            <span className="font-mono font-semibold">{session.currencySymbol}{parseFloat(pair.creditAmount || "0").toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-300 flex justify-between text-sm">
                    <span className="text-emerald-700 font-medium">Total Dr: {session.currencySymbol}{totalDebits.toLocaleString()}</span>
                    <span className="text-rose-700 font-medium">Total Cr: {session.currencySymbol}{totalCredits.toLocaleString()}</span>
                  </div>
                </div>

                {/* Navigation Buttons */}
                <div className="flex justify-center gap-3">
                  {!stepFeedback.isCorrect && (
                    <Button
                      variant="outline"
                      onClick={handleRetryStep}
                      className="border-amber-300 text-amber-700 hover:bg-amber-50"
                    >
                      <RefreshCw className="size-4 mr-2" />
                      Try Again
                    </Button>
                  )}
                  <Button
                    onClick={handleNextStep}
                    className={cn(
                      session.currentStep + 1 >= session.totalSteps
                        ? "bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700"
                        : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
                    )}
                  >
                    {session.currentStep + 1 >= session.totalSteps ? (
                      <>
                        <Sparkles className="size-4 mr-2" />
                        See Final Results
                      </>
                    ) : (
                      <>
                        <ChevronRight className="size-4 mr-2" />
                        Next Transaction
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Final Results - When completed */}
      {session.isCompleted && (
        <Card className="border-2 border-violet-300">
          <CardHeader className="bg-gradient-to-r from-violet-50 to-purple-50">
            <CardTitle className="flex items-center gap-2 text-violet-700">
              <Sparkles className="size-5" />
              Test Complete!
            </CardTitle>
            <CardDescription>
              Here's how you did on this practical test
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-6">
            {/* Score Summary */}
            <div className="p-6 rounded-xl bg-gradient-to-r from-violet-100 to-purple-100 border border-violet-200 mb-6">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xl font-semibold text-violet-800">Final Score</h4>
                  <p className="text-violet-600">
                    {correctAnswers} of {totalAnswered} transactions correct
                  </p>
                </div>
                <div className={cn(
                  "text-5xl font-bold",
                  finalScore >= 80 ? "text-emerald-600" :
                  finalScore >= 50 ? "text-amber-600" : "text-rose-600"
                )}>
                  {finalScore}%
                </div>
              </div>
              <Progress
                value={finalScore}
                className={cn(
                  "h-4 mt-4",
                  finalScore >= 80 ? "bg-emerald-100" :
                  finalScore >= 50 ? "bg-amber-100" : "bg-rose-100"
                )}
              />
            </div>

            {/* Answer Review */}
            <div className="space-y-3">
              <h5 className="font-semibold text-slate-700 mb-3">Review Your Answers:</h5>
              {session.stepAnswers.map((answer, index) => {
                const transaction = session.transactions[answer.transactionIndex];
                return (
                  <div
                    key={index}
                    className={cn(
                      "p-4 rounded-xl border-2",
                      answer.isCorrect
                        ? "bg-emerald-50 border-emerald-200"
                        : "bg-rose-50 border-rose-200"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      {answer.isCorrect ? (
                        <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="size-5 text-rose-600 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-slate-800">
                            Transaction {answer.transactionIndex + 1}: {transaction?.description}
                          </span>
                          <Badge className="font-mono bg-slate-100 text-slate-700">
                            {session.currencySymbol}{transaction?.amount.toLocaleString()}
                          </Badge>
                        </div>
                        <div className="text-sm text-slate-600 mb-2">
                          Your entries:{" "}
                          {answer.entries.map((e, i) => (
                            <span key={i}>
                              {i > 0 && " | "}
                              <span className={e.isDebit ? "text-emerald-700" : "text-rose-700"}>
                                {e.isDebit ? "Dr" : "Cr"} {e.accountName} {session.currencySymbol}{parseFloat(e.amount).toLocaleString()}
                              </span>
                            </span>
                          ))}
                        </div>
                        {answer.feedback && (
                          <p className="text-sm text-slate-600 italic">{answer.feedback}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="flex justify-center gap-3 mt-6">
              <Button onClick={onReset} variant="outline">
                <RefreshCw className="size-4 mr-2" />
                Try Another Exercise
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Upcoming Transactions Preview */}
      {!session.isCompleted && session.currentStep < session.totalSteps - 1 && (
        <Card className="border border-slate-200">
          <CardHeader>
            <CardTitle className="text-sm text-slate-600 flex items-center gap-2">
              <Clock className="size-4" />
              Upcoming Transactions
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-2">
              {session.transactions.slice(session.currentStep + 1, session.currentStep + 4).map((t, idx) => (
                <div key={t.id} className="flex items-center gap-3 p-2 rounded-lg bg-slate-50">
                  <div className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center text-xs text-slate-600">
                    {session.currentStep + 2 + idx}
                  </div>
                  <span className="text-sm text-slate-600 flex-1 truncate">{t.description}</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {session.currencySymbol}{t.amount.toLocaleString()}
                  </Badge>
                </div>
              ))}
              {session.transactions.length - session.currentStep - 1 > 3 && (
                <p className="text-xs text-slate-400 text-center">
                  +{session.transactions.length - session.currentStep - 4} more transactions
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
