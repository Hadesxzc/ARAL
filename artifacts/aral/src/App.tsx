import { Switch, Route, Redirect, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import NotFound from "@/pages/not-found";
import Workspace from "@/pages/workspace";
import Landing from "@/pages/landing";
import Jobs from "@/pages/jobs";
import Programs from "@/pages/programs";
import Method from "@/pages/about";
import Model from "@/pages/model";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, retry: 1 } } });

function Router() {
  return (
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/assessment" component={Workspace} />
      <Route path="/jobs" component={Jobs} />
      <Route path="/programs" component={Programs} />
      <Route path="/model" component={Model} />
      <Route path="/about" component={Method} />
      <Route path="/results"><Redirect to="/assessment" /></Route>
      <Route path="/method"><Redirect to="/about" /></Route>
      <Route path="/admin"><Redirect to="/model" /></Route>
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <Router />
      </WouterRouter>
    </QueryClientProvider>
  );
}
