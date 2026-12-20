package app.yiyezhang.prototype;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;

// One immutable ledger per revision. Publish the complete file with a same-directory rename.
// The application has a single process, including during Activity recreation.
final class BookFile {
    private final File live,stage;
    private static final int LIMIT=24*1024*1024;
    interface Envelope { long revision(String raw) throws Exception; }
    interface Publish { void replace(File stage,File live) throws Exception; }
    private final Envelope envelope;
    private final Publish publish;
    BookFile(File directory,Envelope envelope,Publish publish) {
        if(directory==null)throw new IllegalStateException("Missing private directory");
        live=new File(directory,"ledger.v1");
        stage=new File(directory,"ledger.pending");
        this.envelope=envelope;
        this.publish=publish;
    }
    private String load() throws IOException {
        if(!live.exists())return "";
        if(live.length()<2||live.length()>LIMIT)throw new IOException();
        byte[] bytes=new byte[(int)live.length()];
        try(DataInputStream in=new DataInputStream(new FileInputStream(live))){in.readFully(bytes);}
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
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
                long rev=old.isEmpty()?0:envelope.revision(old);
                if(rev<0||rev==Long.MAX_VALUE||(!old.isEmpty()&&rev==0))return 0;
                if(expected!=rev)return 2;
                if(envelope.revision(json)!=rev+1)return 0;
                byte[] payload=json.getBytes(StandardCharsets.UTF_8);
                if(payload.length>LIMIT)return 0;
                try(FileOutputStream out=new FileOutputStream(stage)){
                    out.write(payload);out.getFD().sync();
                }
                publish.replace(stage,live);
                return 1;
            }catch(Exception failure){return 0;}
        }
    }
}
