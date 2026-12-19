package app.yiyezhang.prototype;

import android.content.Context;
import android.system.Os;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

// One immutable ledger per revision. Publish the complete file with a same-directory rename.
// The application has a single process, including during Activity recreation.
final class BookFile {
    private final File live,stage;
    private static final int LIMIT=24*1024*1024;
    BookFile(Context app) {
        live=new File(app.getNoBackupFilesDir(),"ledger.v1");
        stage=new File(app.getNoBackupFilesDir(),"ledger.pending");
    }
    private String load() throws IOException {
        if(!live.exists())return "";
        if(live.length()<2||live.length()>LIMIT)throw new IOException();
        byte[] bytes=new byte[(int)live.length()];
        try(DataInputStream in=new DataInputStream(new FileInputStream(live))){in.readFully(bytes);}
        return new String(bytes,StandardCharsets.UTF_8);
    }
    String read() {
        synchronized(BookFile.class){
            try{return load();}catch(Exception failure){return "!";}
        }
    }
    int save(long expected,String json){
        synchronized(BookFile.class){
            try{
                String old=load();
                long rev=old.isEmpty()?0:new JSONObject(old).getLong("rev");
                if(expected!=rev)return 2;
                JSONObject next=new JSONObject(json);
                if(next.getLong("rev")!=rev+1||!"yiyezhang".equals(next.getJSONObject("book").getString("format")))return 0;
                byte[] payload=json.getBytes(StandardCharsets.UTF_8);
                if(payload.length>LIMIT)return 0;
                try(FileOutputStream out=new FileOutputStream(stage)){
                    out.write(payload);out.getFD().sync();
                }
                Os.rename(stage.getAbsolutePath(),live.getAbsolutePath());
                return 1;
            }catch(Exception failure){return 0;}
        }
    }
}
