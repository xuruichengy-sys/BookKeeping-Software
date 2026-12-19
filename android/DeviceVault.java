package app.yiyezhang.prototype;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

// Only a sealed configuration is stored in the private application directory.
final class DeviceVault {
    private static final String NAME="yiyezhang.provider.v1";
    private final SharedPreferences prefs;
    DeviceVault(Context context) { prefs=context.getSharedPreferences("device",Context.MODE_PRIVATE); }
    private KeyStore store() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }
    void save(JSONObject config) throws Exception {
        SecretKey key=(SecretKey)store().getKey(NAME,null);
        if(key==null){
            KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(NAME,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
            key=gen.generateKey();
        }
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key);
        byte[] data=cipher.doFinal(config.toString().getBytes(StandardCharsets.UTF_8));
        if(!prefs.edit().putString("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP))
            .putString("data",Base64.encodeToString(data,Base64.NO_WRAP)).commit())throw new Exception();
    }
    JSONObject load() throws Exception {
        if(!prefs.contains("data"))return null;
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,store().getKey(NAME,null),
            new GCMParameterSpec(128,Base64.decode(prefs.getString("iv",""),Base64.NO_WRAP)));
        return new JSONObject(new String(cipher.doFinal(Base64.decode(prefs.getString("data",""),Base64.NO_WRAP)),StandardCharsets.UTF_8));
    }
    void forget() throws Exception {
        KeyStore ks=store();
        if(ks.containsAlias(NAME))ks.deleteEntry(NAME);
        if(!prefs.edit().clear().commit())throw new Exception();
    }
}
