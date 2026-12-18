import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import RpcSelect from "@/components/RpcSelect";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DEFAULT_RPC_URL } from "@/lib/rpc";

export default function Settings() {
  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto max-w-lg px-4 py-10">
        <Button variant="ghost" className="mb-6 gap-2 px-0" asChild>
          <Link href="/">
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
        </Button>
        <Card className="space-y-4 p-6">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold">Settings</h1>
            <p className="text-sm text-muted-foreground">
              Wallet balance and payment sends use this node. The default is{" "}
              {DEFAULT_RPC_URL.replace("https://", "")}.
            </p>
          </div>
          <RpcSelect />
        </Card>
      </main>
    </div>
  );
}
