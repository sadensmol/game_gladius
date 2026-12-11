package meet

import (
	"unicode/utf8"

	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/reflect/protoreflect"
)

func validWire(data []byte, message protoreflect.MessageDescriptor, depth int) bool {
	if depth > 6 { return false }
	seen := map[protoreflect.FieldNumber]bool{}
	oneofs := map[protoreflect.FullName]bool{}
	for len(data) > 0 {
		tag, size := protowire.ConsumeVarint(data)
		if size < 0 || size != protowire.SizeVarint(tag) || tag < 8 || tag > 1<<32-1 { return false }
		data = data[size:]
		number, wire := protowire.Number(tag >> 3), protowire.Type(tag & 7)
		field := message.Fields().ByNumber(number)
		if field != nil {
			if seen[number] && !field.IsList() { return false }
			seen[number] = true
			if oneof := field.ContainingOneof(); oneof != nil && !oneof.IsSynthetic() {
				if oneofs[oneof.FullName()] { return false }
				oneofs[oneof.FullName()] = true
			}
			expected := protowire.VarintType
			switch field.Kind() {
			case protoreflect.DoubleKind: expected = protowire.Fixed64Type
			case protoreflect.StringKind, protoreflect.MessageKind: expected = protowire.BytesType
			}
			if wire != expected { return false }
		}
		switch wire {
		case protowire.VarintType:
			value, n := protowire.ConsumeVarint(data)
			if n < 0 || n != protowire.SizeVarint(value) { return false }
			if field != nil && ((field.Kind() == protoreflect.BoolKind && value > 1) ||
				((field.Kind() == protoreflect.Uint32Kind || field.Kind() == protoreflect.EnumKind) && value > 1<<32-1)) { return false }
			data = data[n:]
		case protowire.Fixed64Type:
			if len(data) < 8 { return false }; data = data[8:]
		case protowire.Fixed32Type:
			if len(data) < 4 { return false }; data = data[4:]
		case protowire.BytesType:
			length, n := protowire.ConsumeVarint(data)
			if n < 0 || n != protowire.SizeVarint(length) || length > uint64(len(data)-n) { return false }
			value := data[n:n+int(length)]
			if field != nil {
				if field.Kind() == protoreflect.StringKind && !utf8.Valid(value) { return false }
				if field.Kind() == protoreflect.MessageKind && !validWire(value, field.Message(), depth+1) { return false }
			}
			data = data[n+int(length):]
		default: return false
		}
	}
	return true
}
