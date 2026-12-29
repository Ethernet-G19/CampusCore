package com.campuscore.backend.service;

import com.campuscore.backend.config.MagicLinkProperties;
import com.campuscore.backend.dto.AppointRepRequest;
import com.campuscore.backend.entity.*;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.*;
import com.campuscore.backend.util.SecurityUtils;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MagicLinkSmtpTest {
    @Test void deliversInvitationOverLocalSmtpWithOnlyHashPersisted() throws Exception {
        // Loopback SMTP sink: exercise actual JavaMail transport, not a mocked sender.
        try (ServerSocket server=new ServerSocket(0,1,InetAddress.getLoopbackAddress());
             ExecutorService executor=Executors.newSingleThreadExecutor()) {
            server.setSoTimeout(10000);
            Future<String> delivered=executor.submit(() -> {
                try(Socket socket=server.accept()) {
                    socket.setSoTimeout(10000);
                    BufferedReader in=new BufferedReader(new InputStreamReader(socket.getInputStream(),StandardCharsets.UTF_8));
                    BufferedWriter out=new BufferedWriter(new OutputStreamWriter(socket.getOutputStream(),StandardCharsets.UTF_8));
                    out.write("220 localhost test SMTP\r\n"); out.flush();
                    StringBuilder data=new StringBuilder(); boolean body=false;
                    for(String line;(line=in.readLine())!=null;) {
                        if(body) {
                            if(line.equals(".")) { body=false; out.write("250 accepted\r\n"); }
                            else { data.append(line).append("\r\n"); continue; }
                        } else if(line.startsWith("DATA")) { body=true; out.write("354 send message\r\n"); }
                        else if(line.startsWith("QUIT")) { out.write("221 bye\r\n"); out.flush(); break; }
                        else { out.write("250 OK\r\n"); }
                        out.flush();
                    }
                    return data.toString();
                }
            });
            JavaMailSenderImpl sender=new JavaMailSenderImpl();
            sender.setHost(server.getInetAddress().getHostAddress()); sender.setPort(server.getLocalPort());
            sender.getJavaMailProperties().setProperty("mail.smtp.connectiontimeout","5000");
            sender.getJavaMailProperties().setProperty("mail.smtp.timeout","5000");
            sender.getJavaMailProperties().setProperty("mail.smtp.writetimeout","5000");
            FacultyRepository faculties=mock(FacultyRepository.class);
            BatchRepository batches=mock(BatchRepository.class);
            MagicLinkTokenRepository tokens=mock(MagicLinkTokenRepository.class);
            UserRepository users=mock(UserRepository.class);
            MagicLinkProperties properties=mock(MagicLinkProperties.class);
            when(properties.getBaseUrl()).thenReturn("https://campus.example");
            UUID id=UUID.randomUUID();
            Faculty faculty=new Faculty(id,"Computing");
            UUID degreeId=UUID.randomUUID();
            Degree degree=new Degree(degreeId,"Software Engineering",faculty);
            Batch batch=new Batch(UUID.randomUUID(),"2025 Intake","2025",degree);
            when(faculties.findById(id)).thenReturn(Optional.of(faculty));
            when(batches.findById(batch.getId())).thenReturn(Optional.of(batch));
            User actor=new User();
            actor.setEmail("admin@campus.edu");
            actor.setRole(Role.FACULTY_ADMIN);
            actor.setFaculty(faculty);
            when(users.findWithOrganizationByEmailIgnoreCase(actor.getEmail())).thenReturn(Optional.of(actor));
            AppointRepRequest request=new AppointRepRequest(); request.setEmail("rep@campus.edu");
            request.setFacultyId(id); request.setBatchId(batch.getId()); request.setRole(Role.MAIN_REP);
            new MagicLinkService(tokens,faculties,batches,users,sender,properties)
                    .generateAndSendMagicLink(request,actor.getEmail());
            String message=delivered.get(10,TimeUnit.SECONDS);
            ArgumentCaptor<MagicLinkToken> saved=ArgumentCaptor.forClass(MagicLinkToken.class);
            verify(tokens).save(saved.capture());
            assertTrue(message.contains("rep@campus.edu"));
            assertTrue(message.contains(saved.getValue().getRawToken()));
            assertFalse(message.contains(saved.getValue().getToken()));
            assertEquals(SecurityUtils.hashToken(saved.getValue().getRawToken()),saved.getValue().getToken());
        }
    }
}
