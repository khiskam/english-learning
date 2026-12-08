import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ChartNoAxesColumn,
  House,
  LogOut,
  Settings2,
  Sparkles,
} from "lucide-react";
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  getCurrentUser,
  login,
  logout,
  register,
  updateProfile,
} from "./api/auth";
import { ApiError } from "./api/client";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { Button } from "./components/ui/button";
import { ConfirmationDialog } from "./components/ui/confirmation-dialog";
import { Input } from "./components/ui/input";
import { Badge } from "./components/ui/badge";
import { Card } from "./components/ui/card";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "./components/ui/sidebar";
import { DecksPage } from "./pages/DecksPage";
import { DeckPage } from "./pages/DeckPage";
import { StudyPage } from "./pages/StudyPage";
import { StatisticsPage } from "./pages/StatisticsPage";
import { StudySettingsPage } from "./pages/StudySettingsPage";
import { getStatistics } from "./api/statistics";
import { cn } from "./lib/utils";

const loginSchema = z.object({
  email: z.email("Введите корректный email"),
  password: z.string().min(8, "Минимум 8 символов"),
});
const registerSchema = z
  .object({
    displayName: z.string().trim().min(1, "Введите имя").max(100),
    email: z.email("Введите корректный email"),
    password: z.string().min(8, "Минимум 8 символов").max(128),
    passwordConfirmation: z.string().min(8, "Повторите пароль"),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Пароли не совпадают",
  });

function AppLayout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const user = useQuery({ queryKey: ["user", "me"], queryFn: getCurrentUser });
  const signOut = useMutation({
    mutationFn: logout,
    onSettled: () => {
      queryClient.clear();
      navigate("/login", { replace: true });
    },
  });
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader>
          <Link
            to="/"
            className="flex items-center gap-2 text-xl font-bold tracking-tight text-forest-800 group-data-[collapsible=icon]:justify-center"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest-600 text-white">
              <BookOpen size={19} />
            </span>
            <span className="group-data-[collapsible=icon]:hidden">
              wordwise<span className="text-forest-400">.</span>
            </span>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>ОБУЧЕНИЕ</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/"
                    end
                    className={({ isActive }) =>
                      cn(isActive && "bg-sage-50 text-forest-600")
                    }
                  >
                    <House />
                    <span>Обзор</span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/decks"
                    className={({ isActive }) =>
                      cn(isActive && "bg-sage-50 text-forest-600")
                    }
                  >
                    <BookOpen />
                    <span>Мои колоды</span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/statistics"
                    className={({ isActive }) =>
                      cn(isActive && "bg-sage-50 text-forest-600")
                    }
                  >
                    <ChartNoAxesColumn />
                    <span>Статистика</span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/settings/study"
                    className={({ isActive }) =>
                      cn(isActive && "bg-sage-50 text-forest-600")
                    }
                  >
                    <Settings2 />
                    <span>Настройки обучения</span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <NavLink
                  to="/profile"
                  className={({ isActive }) =>
                    cn(isActive && "bg-sage-50 text-forest-600")
                  }
                >
                  <Settings2 />
                  <span>Профиль</span>
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <div className="flex min-w-0 items-center gap-2 border-t border-sage-100 px-1 pt-3 pb-1 group-data-[collapsible=icon]:justify-center">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sage-100 text-sm font-bold text-forest-600">
              {user.data?.displayName?.slice(0, 1).toUpperCase() ?? "У"}
            </span>
            <span className="min-w-0 text-xs font-semibold text-forest-800 group-data-[collapsible=icon]:hidden">
              {user.data?.displayName ?? "Ученик"}
              <small className="mt-1 block max-w-36 overflow-hidden text-ellipsis text-xs font-normal text-sage-400">
                {user.data?.email ?? ""}
              </small>
            </span>
          </div>
          <Button
            variant="link"
            className="!min-h-9 !justify-start !px-3 !py-2 !text-left !text-xs !font-normal !text-sage-500 !shadow-none hover:!text-coral-600 group-data-[collapsible=icon]:!justify-center group-data-[collapsible=icon]:!px-0"
            onClick={() => setConfirmSignOut(true)}
            disabled={signOut.isPending}
          >
            <LogOut size={16} />
            <span className="group-data-[collapsible=icon]:hidden">Выйти</span>
          </Button>
          <ConfirmationDialog
            open={confirmSignOut}
            title="Выйти из аккаунта?"
            description="Вы уверены, что хотите завершить сеанс?"
            confirmLabel="Выйти"
            pendingLabel="Выходим…"
            pending={signOut.isPending}
            onOpenChange={setConfirmSignOut}
            onConfirm={() => signOut.mutate()}
          />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-sage-100 px-6 max-sm:px-4">
          <SidebarTrigger />
          <span className="text-sm font-semibold text-forest-800 md:hidden">
            wordwise<span className="text-forest-400">.</span>
          </span>
        </header>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  );
}

function LoginPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });
  const mutation = useMutation({
    mutationFn: login,
    onSuccess: ({ user }) => {
      queryClient.setQueryData(["auth", "session"], { id: user.id });
      queryClient.setQueryData(["user", "me"], user);
      navigate("/", { replace: true });
    },
  });
  return (
    <AuthFrame
      title="С возвращением"
      subtitle="Продолжайте учить английский в своём темпе."
      footer={
        <>
          Нет аккаунта?{" "}
          <Link className="font-bold text-forest-600" to="/register">
            Создать аккаунт
          </Link>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={form.formState.errors.email?.message}
          {...form.register("email")}
        />
        <Field
          label="Пароль"
          type="password"
          autoComplete="current-password"
          placeholder="Не менее 8 символов"
          error={form.formState.errors.password?.message}
          {...form.register("password")}
        />
        {mutation.error && <ErrorBanner error={mutation.error} />}
        <Button className="mt-1 w-full" disabled={mutation.isPending}>
          {mutation.isPending ? "Входим…" : "Войти"}
        </Button>
      </form>
    </AuthFrame>
  );
}

function RegisterPage() {
  const navigate = useNavigate();
  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });
  const mutation = useMutation({
    mutationFn: register,
    onSuccess: () =>
      navigate("/login", { replace: true, state: { registered: true } }),
  });
  return (
    <AuthFrame
      title="Создайте аккаунт"
      subtitle="Ваш словарь и прогресс будут храниться отдельно."
      footer={
        <>
          Уже зарегистрированы?{" "}
          <Link className="font-bold text-forest-600" to="/login">
            Войти
          </Link>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        <Field
          label="Имя"
          autoComplete="name"
          placeholder="Как к вам обращаться?"
          error={form.formState.errors.displayName?.message}
          {...form.register("displayName")}
        />
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={form.formState.errors.email?.message}
          {...form.register("email")}
        />
        <Field
          label="Пароль"
          type="password"
          autoComplete="new-password"
          placeholder="Минимум 8 символов"
          error={form.formState.errors.password?.message}
          {...form.register("password")}
        />
        <Field
          label="Повторите пароль"
          type="password"
          autoComplete="new-password"
          error={form.formState.errors.passwordConfirmation?.message}
          {...form.register("passwordConfirmation")}
        />
        {mutation.error && <ErrorBanner error={mutation.error} />}
        <Button className="mt-1 w-full" disabled={mutation.isPending}>
          {mutation.isPending ? "Создаём аккаунт…" : "Зарегистрироваться"}
        </Button>
      </form>
    </AuthFrame>
  );
}

function ProfilePage() {
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["user", "me"],
    queryFn: getCurrentUser,
  });
  const form = useForm<{ displayName: string }>({
    values: { displayName: profile.data?.displayName ?? "" },
  });
  const mutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (user) => queryClient.setQueryData(["user", "me"], user),
  });
  return (
    <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
      <PageTitle
        eyebrow="УЧЁТНАЯ ЗАПИСЬ"
        title="Профиль"
        description="Управляйте данными своего аккаунта."
      />
      {profile.isPending ? (
        <Loading />
      ) : profile.isError ? (
        <ErrorBanner error={profile.error} />
      ) : (
        <Card asChild className="grid max-w-xl gap-5 p-6 max-sm:p-5 grid gap-4">
          <form onSubmit={form.handleSubmit((value) => mutation.mutate(value))}>
            <Field
              label="Имя"
              autoComplete="name"
              {...form.register("displayName", {
                required: "Введите имя",
                maxLength: 100,
              })}
              error={form.formState.errors.displayName?.message}
            />
            <Field
              label="Email"
              type="email"
              value={profile.data.email}
              readOnly
              disabled
            />
            {mutation.isSuccess && (
              <p className="m-0 text-xs text-forest-600" role="status">
                Изменения сохранены.
              </p>
            )}
            {mutation.error && <ErrorBanner error={mutation.error} />}
            <Button
              className="justify-self-start"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Сохраняем…" : "Сохранить изменения"}
            </Button>
          </form>
        </Card>
      )}
    </section>
  );
}

function DashboardPage() {
  const user = useQuery({ queryKey: ["user", "me"], queryFn: getCurrentUser });
  const statistics = useQuery({
    queryKey: ["statistics"],
    queryFn: getStatistics,
  });
  const today = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(new Date())
    .toLocaleUpperCase("ru-RU");
  return (
    <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12 pt-12 max-sm:pt-7">
      <div className="mb-8 flex items-center justify-between max-sm:items-start max-sm:gap-3 max-sm:mb-5">
        <div>
          <p className="text-xs font-bold tracking-widest text-sage-400 mb-3">
            {today}
          </p>
          <h1 className="m-0 text-3xl max-sm:text-2xl tracking-tight text-forest-800 max-sm:max-w-64 max-sm:text-2xl">
            С возвращением, {user.data?.displayName?.split(" ")[0] ?? "ученик"}{" "}
            <span className="text-2xl text-amber-300">✦</span>
          </h1>
          <p className="mt-2 mb-0 text-sm leading-relaxed text-sage-500">
            Несколько минут практики — и английский становится увереннее.
          </p>
        </div>
        <span className="grid size-12 place-items-center rounded-xl bg-sage-100 text-forest-500 max-sm:size-10 max-sm:shrink-0">
          <Sparkles size={24} />
        </span>
      </div>
      <div className="relative flex min-h-64 overflow-hidden rounded-2xl bg-forest-600 px-10 py-8 text-white max-md:px-7 max-sm:min-h-80 max-sm:p-6">
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-sage-400/20 via-transparent to-forest-800/20"
          aria-hidden="true"
        />
        <div className="relative z-10 w-1/2 max-sm:w-full">
          <Badge className="inline-flex items-center rounded-full px-2 py-1 text-xs font-bold tracking-widest bg-white/10 text-sage-100">
            ВАША ПРАКТИКА
          </Badge>
          <h2 className="mt-4 mb-2 text-3xl leading-tight tracking-tight max-sm:text-2xl">
            Каждое слово
            <br />
            приближает к цели.
          </h2>
          <p className="mb-4 max-w-sm text-xs leading-relaxed text-sage-100 max-sm:max-w-64">
            Создайте колоду или продолжите повторять слова по расписанию.
          </p>
          <div className="flex items-center gap-3 max-sm:flex-wrap max-sm:gap-3">
            <Button asChild variant="white">
              <Link to="/study">
                Начать повторение <span aria-hidden="true">→</span>
              </Link>
            </Button>
            <Link
              className="text-xs font-semibold text-sage-100 hover:text-white"
              to="/decks"
            >
              Все колоды
            </Link>
          </div>
        </div>
        <div
          className="absolute inset-y-0 left-1/2 max-md:left-1/2 max-sm:top-28 right-0 bottom-0 left-1/3 max-sm:opacity-50"
          aria-hidden="true"
        >
          <div className="absolute top-3 right-8 size-64 rounded-full border border-sage-50 max-sm:top-11 max-sm:right-2 max-sm:size-52" />
          <div className="absolute top-3 right-8 size-64 rounded-full border border-sage-50 max-sm:top-11 max-sm:right-2 max-sm:size-52 top-9 right-16 size-56 max-sm:top-16 max-sm:right-6 max-sm:size-42" />
          <div className="absolute flex h-26 w-48 flex-col justify-center rounded-xl bg-sage-50 px-5 py-4 font-serif text-xl text-forest-800 shadow-lg max-md:w-40 max-sm:top-24 max-sm:right-6 top-12 right-20 scale-90 rotate-6 opacity-80 max-sm:top-16 max-sm:right-10">
            practice
            <small className="mt-2 text-xs text-sage-500">практика</small>
          </div>
          <div className="absolute flex h-26 w-48 flex-col justify-center rounded-xl bg-sage-50 px-5 py-4 font-serif text-xl text-forest-800 shadow-lg max-md:w-40 max-sm:top-24 max-sm:right-6 top-28 right-16 -rotate-12 max-sm:top-24 max-sm:right-6">
            curiosity
            <small className="mt-2 text-xs text-sage-500">
              любознательность
            </small>
            <span className="absolute right-4 text-xl text-amber-300">✦</span>
          </div>
        </div>
      </div>
      {statistics.data && (
        <div className="mt-4 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
          <Metric label="Колоды" value={statistics.data.deckCount} />
          <Metric label="Карточки" value={statistics.data.cardCount} />
          <Metric
            label="Новых слов доступно сегодня"
            value={statistics.data.newAvailableToday}
          />
          <Metric
            label="Повторений сегодня"
            value={statistics.data.reviewsToday}
          />
        </div>
      )}
      {statistics.isError && (
        <p
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          Не удалось обновить статистику.
        </p>
      )}
      <div className="mt-9 mb-4 flex items-end justify-between">
        <div>
          <h2 className="mb-1 text-lg tracking-tight text-forest-800">
            Ваши колоды
          </h2>
          <p className="mb-0 text-xs text-sage-400">
            Откройте колоду, чтобы добавить слово или посмотреть прогресс.
          </p>
        </div>
        <Link
          to="/decks"
          className="text-xs font-bold text-forest-600 hover:underline"
        >
          Все колоды <span aria-hidden="true">→</span>
        </Link>
      </div>
      <Card className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
        <span className="mb-3 grid size-11 place-items-center rounded-xl bg-sage-50 text-forest-500">
          <BookOpen size={22} />
        </span>
        <h3 className="mb-1 text-sm text-forest-800">
          {statistics.data?.deckCount
            ? "Продолжайте в своём темпе"
            : "Пока здесь пусто"}
        </h3>
        <p className="mb-3 max-w-xs text-xs leading-relaxed text-sage-400">
          {statistics.data?.deckCount
            ? "Карточки и сроки повторения сохраняются автоматически."
            : "Добавьте несколько слов в первую колоду — и карточки появятся здесь."}
        </p>
        <Link
          to="/decks"
          className="text-xs font-bold text-forest-600 hover:underline"
        >
          Создать колоду <span aria-hidden="true">→</span>
        </Link>
      </Card>
    </section>
  );
}

function AuthFrame({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-sage-50 to-background px-4 py-7">
      <Link
        to="/login"
        className="flex w-fit items-center gap-2 text-xl font-bold tracking-tight text-forest-800 max-sm:text-lg mb-6"
      >
        <span className="grid size-9 place-items-center rounded-xl bg-forest-600 text-white max-sm:size-8">
          <BookOpen size={19} />
        </span>
        <span>
          wordwise<span className="text-forest-400">.</span>
        </span>
      </Link>
      <section className="w-full max-w-lg rounded-2xl border border-sage-100 bg-white p-8 shadow-lg max-sm:px-5 max-sm:py-6">
        <div className="mb-6">
          <span className="text-xs font-bold tracking-widest text-sage-400 mb-2 block">
            ENGLISH LEARNING CARDS
          </span>
          <h1 className="m-0 text-2xl tracking-tight text-forest-800">
            {title}
          </h1>
          <p className="mt-2 mb-0 text-xs leading-relaxed text-sage-500">
            {subtitle}
          </p>
        </div>
        {children}
        <div className="mt-5 border-t border-sage-100 pt-4 text-center text-xs text-sage-500">
          {footer}
        </div>
      </section>
      <p className="mt-5 mb-0 text-xs text-sage-400">
        Ваши слова. Ваш темп. Ваш прогресс.
      </p>
    </main>
  );
}

function Field({
  label,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const id = props.id ?? props.name;
  return (
    <div className="grid gap-2">
      <label className="text-xs font-bold text-sage-700" htmlFor={id}>
        {label}
      </label>
      <Input
        id={id}
        className={error ? "border-coral-400" : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {error && (
        <span id={`${id}-error`} className="text-xs text-coral-600">
          {error}
        </span>
      )}
    </div>
  );
}
function ErrorBanner({ error }: { error: unknown }) {
  const message =
    error instanceof ApiError
      ? error.message
      : error instanceof Error
        ? error.message
        : "Попробуйте ещё раз.";
  return (
    <p
      className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
      role="alert"
    >
      {message}
    </p>
  );
}
function Loading() {
  return (
    <p className="text-sm text-sage-500" role="status">
      Загружаем…
    </p>
  );
}
function PageTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <header className="mb-8">
      <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
        {eyebrow}
      </p>
      <h1 className="m-0 text-3xl tracking-tight text-forest-800 max-sm:text-2xl">
        {title}
      </h1>
      <p className="mt-2 mb-0 text-sm leading-relaxed text-sage-500">
        {description}
      </p>
    </header>
  );
}
function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-sage-100 bg-white px-4 py-3 max-sm:p-3">
      <span className="text-xs text-sage-500">{label}</span>
      <strong className="text-lg text-forest-700">{value}</strong>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="decks" element={<DecksPage />} />
          <Route path="decks/:deckId" element={<DeckPage />} />
          <Route path="statistics" element={<StatisticsPage />} />
          <Route path="settings/study" element={<StudySettingsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="study" element={<StudyPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
