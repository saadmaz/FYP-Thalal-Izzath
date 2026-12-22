-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

