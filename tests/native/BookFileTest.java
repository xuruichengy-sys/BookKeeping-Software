package app.yiyezhang.prototype;

import java.io.*;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

// Host JVM exercises the production file operations with a simple envelope
// decoder and host atomic rename in place of Android's JSONObject and Os.
public final class BookFileTest {
    private static void require(boolean condition,String name) {
        if (!condition) throw new AssertionError(name);
    }
    public static void main(String[] args) throws Exception {
        Path dir=Files.createTempDirectory(Paths.get(args[0]),"book-");
        Path file=dir.resolve("ledger.v1"), pending=dir.resolve("ledger.pending");
        BookFile.Envelope revision=raw->Long.parseLong(raw.substring(0,raw.indexOf('|')));
        BookFile.Publish move=(stage,live)->Files.move(stage.toPath(),live.toPath(),
            StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        BookFile store=new BookFile(dir.toFile(),revision,move);
        require(store.read().equals(""),"empty");
        require(store.save(0,"1|早餐 · 8.50")==1,"first save");
        require(store.save(0,"1|other")==2,"stale writer");
        require(store.save(1,"3|skip")==0,"skipped revision");
        require(store.save(1,"malformed")==0,"bad envelope");
        BookFile crash=new BookFile(dir.toFile(),revision,(stage,live)->{throw new IOException("simulate interrupted publication");});
        require(crash.save(1,"2|incomplete")==0,"interrupted rename");
        require(Files.exists(pending),"staged copy");
        BookFile restarted=new BookFile(dir.toFile(),revision,move);
        require(restarted.read().equals("1|早餐 · 8.50"),"restart preserves old snapshot");
        require(restarted.save(1,"2|工资")==1,"replace orphan stage");
        require(!Files.exists(pending),"published");
        int n=12;
        ExecutorService workers=Executors.newFixedThreadPool(n);
        AtomicInteger success=new AtomicInteger(),stale=new AtomicInteger();
        CountDownLatch go=new CountDownLatch(1);
        for(int i=0;i<n;i++){
            int id=i;
            workers.execute(()->{
                try{go.await();}catch(InterruptedException ex){throw new AssertionError(ex);}
                BookFile instance=new BookFile(dir.toFile(),revision,move);
                int status=instance.save(2,"3|writer "+id);
                if(status==2)stale.incrementAndGet();
                if(status==1)success.incrementAndGet();
            });
        }
        go.countDown();
        workers.shutdown();
        require(workers.awaitTermination(12,TimeUnit.SECONDS),"workers complete");
        require(success.get()==1&&stale.get()==n-1,"exactly one commit");
        String third=store.read();
        require(third.startsWith("3|writer "),"complete concurrent result");
        require(store.save(3,"4|"+"a".repeat(24*1024*1024))==0,"oversize rejected");
        require(store.read().equals(third),"oversize preserves old snapshot");
        Files.write(file,new byte[]{(byte)0xc3,0x28});
        require("!".equals(store.read()),"corrupt UTF-8 rejected");
        require(store.save(3,"4|bad")==0,"cannot overwrite corrupt file");
        Files.write(file,new byte[]{1});
        require("!".equals(store.read()),"truncated file rejected");
        System.out.println("PASS JVM file storage, UTF-8, stale versions, interrupted rename, 12 writers, limits, corruption");
    }
}
